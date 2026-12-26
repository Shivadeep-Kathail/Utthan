import { useState } from 'react';
import { useFirstSight } from '@/hooks/useFirstSight';
import { roundPercentage, toPercentage } from '@/utils/campaigns';
import { describeStitches, layStitches, MAX_ON_CARD, sew } from '@/utils/stitches';
import { cn } from '@/lib/utils';

const NEEDS = {
  money: { label: 'Money raised', done: 'raised' },
  goods: { label: 'Goods collected', done: 'received' },
  people: { label: 'Places taken', done: 'joined' },
};

const isOwn = ({ kind }) => kind === 'mine' || kind === 'selected';

/**
 * The stitches with what moves now, see sew(). They are sewn when the track is
 * seen for the first time, and after that only what changes. Returns [ref,
 * line], and a line without stitches until the track is seen.
 */
function useSewing(name, stitches) {
  const [box, isSeen] = useFirstSight(name);
  const picture = JSON.stringify(stitches);
  const [drawn, setDrawn] = useState(() => ({
    turn: 0, picture, isSeen, line: sew([], stitches, { isStill: true }),
  }));

  let now = drawn;
  if (drawn.picture !== picture || drawn.isSeen !== isSeen) {
    const turn = drawn.turn + 1;
    const line = sew(drawn.line, stitches, {
      turn, isFirstSight: isSeen && !drawn.isSeen, isStill: !isSeen,
    });
    now = { turn, picture, isSeen, line };
    setDrawn(now);
  }
  return [box, isSeen ? now.line : now.line.map(({ size }) => ({ size, pieces: [] }))];
}

/** `before` and `after` are the pieces next to it in the same stitch. */
function Piece({ kind, from, to, sewn, filled, delay = 0, before, after }) {
  const isOthers = !isOwn({ kind });
  const isAfterOwn = isOthers && before && isOwn(before);
  const isBeforeOwn = isOthers && after && isOwn(after);

  return (
    <span
      className={`stitch-piece stitch-piece--${kind}`}
      data-sewn={sewn === undefined ? undefined : ''}
      data-after-own={isAfterOwn ? '' : undefined}
      data-before-own={isBeforeOwn ? '' : undefined}
      style={{
        '--from': from, '--to': to, '--own-from': isAfterOwn ? before.from : undefined,
        '--sewn': sewn, '--delay': `${delay}ms`,
      }}
    >
      {kind === 'mine' && (
        <span
          className="stitch-fill"
          data-filled={filled === undefined ? undefined : ''}
          style={{ '--filled': filled }}
        />
      )}
    </span>
  );
}

/**
 * How far one need of a campaign is, as a line of stitches. Only for what a
 * campaign has received, never as a decoration.
 *
 * - name:            the same wherever this need is shown, see getTrackName.
 *                    Its stitches are then sewn in the first time they are
 *                    seen, and not again until the page is reloaded
 * - need:            'money', 'goods' or 'people'
 * - goal, given:     numbers. `given` includes your own
 * - promised:        goods that were pledged and not collected yet, by everybody
 * - mine:            your own part, { given, promised, selected }. Leave it out
 *                    where nobody can give, and no space is kept for "You"
 * - format:          writes an amount, such as formatCurrency
 * - label:           its name for screen readers, when a page has several
 * - note:            a <LiveNote>, on the line below
 * - isOnCard:        in a list. One row, without the line below. Screen readers
 *                    only hear the percentage, because the numbers are right
 *                    above and lists don't know what was promised
 *
 * All amounts are also in the text next to it, because a stitch is a rounded
 * amount.
 */
function StitchTrack({
  name, need, goal, given = 0, promised = 0, mine, format = String, label, note, isOnCard,
  className,
}) {
  const { unit, stitches, labelAt } = layStitches({
    goal, given, promised, mine, most: isOnCard ? MAX_ON_CARD : undefined,
  });
  const [box, line] = useSewing(name, stitches);
  const hasOwn = stitches.some(({ pieces }) => pieces.some(isOwn));

  // More than 20 become two equal rows where the line is narrow
  const perRow = Math.ceil(line.length / 2);
  const rows = line.length > MAX_ON_CARD ? [line.slice(0, perRow), line.slice(perRow)] : [line];

  return (
    <div className={cn('stitch-box', className)}>
      <div
        ref={box}
        role="progressbar"
        aria-label={label ?? NEEDS[need].label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={roundPercentage(toPercentage(given, goal))}
        aria-valuetext={
          isOnCard
            ? undefined
            : describeStitches({ goal, given, promised, mine, done: NEEDS[need].done, format })
        }
        className="stitch-track"
        data-label={mine ? Math.floor(labelAt / perRow) + 1 : undefined}
        data-rows={rows.length}
      >
        {rows.map((row, r) => (
          <span
            key={r}
            className="stitch-row"
            style={{ '--stitches': row.length, '--share': row.length / rows[0].length }}
          >
            {row.map(({ size, pieces }, i) => {
              const index = r * perRow + i;
              return (
                <span key={index} className="stitch" style={{ '--size': size }}>
                  {hasOwn && index === labelAt && <span className="stitch-label">You</span>}
                  {pieces
                    .filter(({ kind }) => kind !== 'needed')
                    .map(({ key, ...piece }, p, shown) => (
                      <Piece key={key} {...piece} before={shown[p - 1]} after={shown[p + 1]} />
                    ))}
                </span>
              );
            })}
          </span>
        ))}
      </div>
      {!isOnCard && (
        <div className="mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
          <p>1 stitch = {format(unit)}</p>
          {note}
        </div>
      )}
    </div>
  );
}

const NAMES = {
  given: 'Given',
  promised: 'Promised, not collected yet',
  mine: 'You',
  needed: 'Still needed',
  selected: 'You, chosen',
};

/**
 * What the stitches mean. `kinds` lists only those that can appear. One that is
 * in `hidden` can't be seen now, but keeps its place, so nothing moves later.
 */
function StitchLegend({ kinds, hidden = [], className }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground', className)}>
      {kinds.map((kind) => (
        <li
          key={kind}
          className={cn('flex items-center gap-2', hidden.includes(kind) && 'invisible')}
        >
          <span className="stitch stitch--sample" aria-hidden="true">
            {kind !== 'needed' && <Piece kind={kind} from={0} to={1} />}
          </span>
          {NAMES[kind]}
        </li>
      ))}
    </ul>
  );
}

export { StitchTrack, StitchLegend };
