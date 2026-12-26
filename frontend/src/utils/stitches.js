/**
 * How a goal is drawn as a line of stitches. One stitch is always a round
 * amount, so ₹2,50,000 is 25 stitches of ₹10,000, and 18 places are 18.
 */

const MAX_STITCHES = 40;
/** On a card in a list, so that they are always in one row. */
export const MAX_ON_CARD = 20;

/** What one stitch stands for: the smallest of 1, 2, 5, 10, 20, 50… that fits. */
export function getStitchUnit(goal, most = MAX_STITCHES) {
  if (!Number.isFinite(goal)) return 1;
  for (let power = 1; ; power *= 10) {
    for (const step of [1, 2, 5]) {
      if (Math.ceil(goal / (step * power)) <= most) return step * power;
    }
  }
}

// Smaller than this is a rounding error and not an amount
const NOTHING = 1e-6;

/**
 * The stitches for a goal, from left to right: given, then promised, then what
 * is chosen but not confirmed, then still needed.
 *
 * - given, promised: by everybody, with your own part included
 * - mine: your own part as { given, promised, selected }
 * - most: how many stitches there can be
 *
 * Returns { unit, stitches, labelAt }. A stitch is { size, pieces }: `size` is
 * 1, or less for the last one when the goal isn't a round number, and a piece
 * is { kind, from, to } as fractions of its stitch. `labelAt` is where "You"
 * is written: your first stitch, or the one that would be yours.
 */
export function layStitches({ goal, given = 0, promised = 0, mine = {}, most }) {
  const unit = getStitchUnit(goal, most);

  // Yours come first here, so more than the goal never pushes them out
  let room = Math.max(goal, 0);
  const take = (amount = 0) => {
    const taken = Math.min(Math.max(amount, 0), room);
    room -= taken;
    return taken;
  };
  const myGiven = take(mine.given);
  const myPromised = take(mine.promised);
  const selected = take(mine.selected);
  const othersGiven = take(given - (mine.given ?? 0));
  const othersPromised = take(promised - (mine.promised ?? 0));

  let end = 0;
  const parts = [
    ['given', othersGiven],
    ['mine', myGiven],
    ['promised', othersPromised],
    ['mine', myPromised],
    ['selected', selected],
    ['needed', room],
  ].map(([kind, amount]) => {
    const from = end;
    end += amount;
    return { kind, from, to: end };
  });

  const stitches = Array.from({ length: Math.ceil(goal / unit) || 0 }, (_, i) => {
    const left = i * unit;
    const length = Math.min(unit, goal - left);
    return {
      size: length / unit,
      pieces: parts
        .map(({ kind, from, to }) => ({
          kind,
          from: Math.max(from - left, 0) / length,
          to: Math.min(to - left, length) / length,
        }))
        .filter(({ from, to }) => to - from > NOTHING),
    };
  });

  const own = parts.find(
    ({ kind, from, to }) =>
      (kind === 'mine' || kind === 'selected') && to - from > NOTHING,
  );
  const start = own?.from ?? othersGiven + othersPromised;
  const labelAt = Math.max(Math.min(Math.floor(start / unit + NOTHING), stitches.length - 1), 0);

  return { unit, stitches, labelAt };
}

const OWN = ['mine', 'selected'];
const isOwn = ({ kind }) => OWN.includes(kind);

// One stitch takes SEWING_MS. The last one starts at most SPREAD_MS after the
// first, so a whole line never takes more than 600ms
const SEWING_MS = 200;
const SPREAD_MS = 400;
const LONGEST_PAUSE_MS = 80;

const isSame = (one, other) =>
  one.kind === other.kind && one.from === other.from && one.to === other.to;

/** How much of a piece was there before, from its left: 0 to 1. */
const getCovered = ({ from, to }, before, kinds) => {
  let end = from;
  for (const piece of before) {
    if (kinds.includes(piece.kind) && piece.from <= end + NOTHING) {
      end = Math.max(end, piece.to);
    }
  }
  const covered = Math.min((end - from) / (to - from), 1);
  return covered > 1 - NOTHING ? 1 : covered;
};

const getOwnLength = (stitches) =>
  stitches.reduce(
    (total, { size, pieces }) =>
      pieces.filter(isOwn).reduce((sum, { from, to }) => sum + (to - from) * size, total),
    0,
  );

/**
 * What has to be sewn to get from the line `before` to the line `after`. Its
 * pieces get
 *
 * - key:     a new one when they changed, so only these move
 * - sewn:    how much of the piece was there before, 0 to 1. It is drawn from
 *            there
 * - filled:  the same for your own that was only an outline, and now counts
 * - delay:   when it starts, in ms. From left to right, except for what you
 *            are choosing, which is there at once
 *
 * Without `sewn` and `filled`, a piece doesn't move. `isFirstSight` sews the
 * whole line, and with `isStill` nothing moves. `turn` is a new number for
 * every change.
 */
export function sew(before, after, { turn = 0, isFirstSight = false, isStill = false }) {
  // Somebody else's gift moves your stitches along, which isn't a new gift
  const hasMoreOwn = getOwnLength(after) - getOwnLength(before) > NOTHING;
  const inOrder = [];

  const line = after.map(({ size, pieces }, i) => ({
    size,
    pieces: pieces.map((piece, j) => {
      const old = before[i]?.pieces ?? [];
      const same = !isFirstSight && old.find((one) => isSame(one, piece));
      if (same) return same; // and it goes on when it is still moving

      const marked = { ...piece, key: `${turn}-${i}-${j}` };
      if (piece.kind === 'needed' || isStill) return marked;
      if (isFirstSight) {
        marked.sewn = 0;
        inOrder.push(marked);
      } else if (isOwn(piece)) {
        const outlined = getCovered(piece, old, OWN);
        const filled = getCovered(piece, old, ['mine']);
        if (outlined < 1) {
          if (hasMoreOwn) marked.sewn = outlined;
        } else if (piece.kind === 'mine' && filled < 1) {
          marked.filled = filled;
          inOrder.push(marked);
        }
      } else {
        const covered = getCovered(piece, old, [piece.kind]);
        if (covered < 1) {
          marked.sewn = covered;
          inOrder.push(marked);
        }
      }
      return marked;
    }),
  }));

  const pause = Math.min(LONGEST_PAUSE_MS, SPREAD_MS / Math.max(inOrder.length - 1, 1));
  inOrder.forEach((piece, i) => { piece.delay = Math.round(i * pause); });
  return line;
}

/** The longest that sewing a line can take. */
export const LONGEST_SEWING_MS = SEWING_MS + SPREAD_MS;

/** The line in words: 22 received, 8 promised including 2 from you, 10 to go, of 40 */
export function describeStitches({
  goal, given = 0, promised = 0, mine = {}, done, format = String,
}) {
  const withMine = (amount) =>
    amount > 0 ? ` including ${format(amount)} from you` : '';
  const parts = [`${format(given)} ${done}${withMine(mine.given)}`];
  if (promised > 0) {
    parts.push(`${format(promised)} promised${withMine(mine.promised)}`);
  }
  if (mine.selected > 0) parts.push(`${format(mine.selected)} chosen by you`);
  parts.push(`${format(Math.max(goal - given - promised, 0))} to go`);
  return `${parts.join(', ')}, of ${format(goal)}`;
}
