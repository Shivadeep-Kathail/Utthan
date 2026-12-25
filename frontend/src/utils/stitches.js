/**
 * How a goal is drawn as a line of stitches. One stitch is always a round
 * amount, so ₹2,50,000 is 25 stitches of ₹10,000, and 18 places are 18.
 */

const MAX_STITCHES = 40;

/** What one stitch stands for: the smallest of 1, 2, 5, 10, 20, 50… that fits. */
export function getStitchUnit(goal) {
  if (!Number.isFinite(goal)) return 1;
  for (let power = 1; ; power *= 10) {
    for (const step of [1, 2, 5]) {
      if (Math.ceil(goal / (step * power)) <= MAX_STITCHES) return step * power;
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
 *
 * Returns { unit, stitches, labelAt }. A stitch is { size, pieces }: `size` is
 * 1, or less for the last one when the goal isn't a round number, and a piece
 * is { kind, from, to } as fractions of its stitch. `labelAt` is where "You"
 * is written: your first stitch, or the one that would be yours.
 */
export function layStitches({ goal, given = 0, promised = 0, mine = {} }) {
  const unit = getStitchUnit(goal);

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
