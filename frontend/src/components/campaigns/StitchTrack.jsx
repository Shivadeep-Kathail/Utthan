import { roundPercentage, toPercentage } from '@/utils/campaigns';
import { describeStitches, layStitches } from '@/utils/stitches';
import { cn } from '@/lib/utils';

const NEEDS = {
  money: { label: 'Money raised', done: 'raised' },
  goods: { label: 'Goods collected', done: 'received' },
  people: { label: 'Places taken', done: 'joined' },
};

const isOwn = ({ kind }) => kind === 'mine' || kind === 'selected';

function Stitch({ stitch, label }) {
  return (
    <span className="stitch" style={{ '--size': stitch.size }}>
      {label && <span className="stitch-label">You</span>}
      {stitch.pieces.map((piece, i) => {
        // The same key before and after confirming, so the outline fills
        const key = isOwn(piece) ? `own-${piece.from}` : `${piece.kind}-${i}`;
        return (
          <span
            key={key}
            className={`stitch-piece stitch-piece--${piece.kind}`}
            style={{ '--from': piece.from, '--length': piece.to - piece.from }}
          />
        );
      })}
    </span>
  );
}

/**
 * How far one need of a campaign is, as a line of stitches.
 *
 * - need:            'money', 'goods' or 'people'
 * - goal, given:     numbers. `given` includes your own
 * - promised:        goods that were pledged and not collected yet, by everybody
 * - mine:            your own part, { given, promised, selected }. Leave it out
 *                    where nobody can give, and no space is kept for "You"
 * - format:          writes an amount, such as formatCurrency
 * - label:           its name for screen readers, when a page has several
 *
 * All amounts are also in the text next to it, because a stitch is a rounded
 * amount.
 */
function StitchTrack({
  need, goal, given = 0, promised = 0, mine, format = String, label, className,
}) {
  const { unit, stitches, labelAt } = layStitches({ goal, given, promised, mine });
  const hasOwn = stitches.some(({ pieces }) => pieces.some(isOwn));

  // More than 20 become two equal rows where the line is narrow
  const perRow = Math.ceil(stitches.length / 2);
  const rows = stitches.length > 20
    ? [stitches.slice(0, perRow), stitches.slice(perRow)]
    : [stitches];

  return (
    <div className={cn('stitch-box', className)}>
      <div
        role="progressbar"
        aria-label={label ?? NEEDS[need].label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={roundPercentage(toPercentage(given, goal))}
        aria-valuetext={describeStitches({
          goal, given, promised, mine, done: NEEDS[need].done, format,
        })}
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
            {row.map((stitch, i) => {
              const index = r * perRow + i;
              return (
                <Stitch key={index} stitch={stitch} label={hasOwn && index === labelAt} />
              );
            })}
          </span>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">1 stitch = {format(unit)}</p>
    </div>
  );
}

/** What the stitches mean. `kinds` lists only those that can appear. */
function StitchLegend({ kinds, className }) {
  const names = {
    given: 'Given',
    promised: 'Promised, not collected yet',
    selected: 'You, chosen',
    mine: 'You',
    needed: 'Still needed',
  };

  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground', className)}>
      {kinds.map((kind) => (
        <li key={kind} className="flex items-center gap-2">
          <span className="stitch stitch--sample" aria-hidden="true">
            <span
              className={`stitch-piece stitch-piece--${kind}`}
              style={{ '--from': 0, '--length': 1 }}
            />
          </span>
          {names[kind]}
        </li>
      ))}
    </ul>
  );
}

export { StitchTrack, StitchLegend };
