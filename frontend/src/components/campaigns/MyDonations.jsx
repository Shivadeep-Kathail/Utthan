import { Check, X } from 'lucide-react';
import { PANEL, PANEL_GRID } from '@/components/campaigns/NeedRow';
import { PointCircle, PointText } from '@/components/campaigns/TrackPoint';
import { describeShare } from '@/utils/campaigns';
import { getAmountRemaining, getTotalGiven, listGivenPoints } from '@/utils/donations';
import { formatCurrency, formatDate } from '@/utils/format';
import { cn } from '@/lib/utils';

const WIDTHS = {
  short: '@min-[32.5rem]:flex-[0_1_10rem]',
  long: '@min-[32.5rem]:flex-[0_1_12.5rem]',
  far: '@min-[32.5rem]:flex-1',
};

/**
 * One point, and the line to the next one: beside each other where the card is
 * at least 520px wide, and a list below that.
 *
 * - lineClass: the colour of the line. The last point has none
 * - width:     how far the next point is, 'far' for the other end of the card
 */
function Point({ icon, isReached = true, note, lineClass, width = 'short', children }) {
  return (
    <li
      className={cn(
        'relative animate-in pb-4 duration-200 fade-in-0 last:pb-0 @min-[32.5rem]:min-w-0 @min-[32.5rem]:pb-0 @min-[32.5rem]:last:flex-none',
        WIDTHS[width],
        lineClass && [
          lineClass,
          'before:absolute before:top-7.75 before:bottom-px before:left-3.5 before:w-0.5',
          '@min-[32.5rem]:before:top-3.5 @min-[32.5rem]:before:right-px @min-[32.5rem]:before:bottom-auto @min-[32.5rem]:before:left-7.75 @min-[32.5rem]:before:h-0.5 @min-[32.5rem]:before:w-auto',
        ],
      )}
    >
      <div className="flex gap-3 @min-[32.5rem]:flex-col @min-[32.5rem]:gap-1.5">
        <PointCircle icon={icon} isReached={isReached} />
        <div className={cn('min-w-0 [overflow-wrap:anywhere]', lineClass && '@min-[32.5rem]:pr-4')}>
          <PointText isReached={isReached} note={note}>{children}</PointText>
        </div>
      </div>
    </li>
  );
}

/** The donations before the ones that are shown one by one. */
function Earlier({ count, amount, refunds, lineClass }) {
  if (count === 0) {
    return (
      <Point icon={X} note="Refunded" lineClass={lineClass} width="long">
        {refunds} earlier gifts
      </Point>
    );
  }
  return (
    <Point
      icon={Check}
      note={refunds > 0 && `${refunds} more refunded`}
      lineClass={lineClass}
      width="long"
    >
      {count} earlier {count === 1 ? 'gift' : 'gifts'}, {formatCurrency(amount)}
    </Point>
  );
}

/** The campaign's goal, at the end of the line. */
function Goal({ campaign }) {
  const remaining = getAmountRemaining(campaign);
  const goal = formatCurrency(campaign.amountNeeded);
  if (remaining === 0) return <Point icon={Check} note={goal}>Goal reached</Point>;
  return (
    <Point
      isReached={false}
      note={
        campaign.status === 'active'
          ? `${formatCurrency(remaining)} to go`
          : `${formatCurrency(campaign.amountRaised ?? 0)} raised`
      }
    >
      Goal {goal}
    </Point>
  );
}

/**
 * What the visitor gave to one campaign, as a point for each donation, and then
 * the campaign's goal. The points are not to scale: how far the campaign is
 * is shown by its stitches.
 *
 * The gifts stand together, and the goal is at the other end. On a wide page
 * the total is on the left, and the points start where the stitches of the row
 * above start.
 *
 * - donations: their own ones for this campaign, in any order and with any
 *              status. Nothing is shown when none of them was paid
 * - campaign:  without an `amountNeeded`, the goal is left out
 */
function MyDonations({ donations, campaign }) {
  const { points, earlier } = listGivenPoints(donations);
  if (points.length === 0) return null;

  const total = getTotalGiven(donations);
  const goal = campaign?.amountNeeded;
  const reached = 'before:bg-foreground';
  const toGoal = goal && (getAmountRemaining(campaign) === 0 ? reached : 'before:bg-input');

  return (
    <div className={cn(PANEL, '@container')}>
      <div className={PANEL_GRID}>
        <div className="mb-4 flex flex-wrap items-baseline gap-x-2.5 @min-[55rem]:mb-0 @min-[55rem]:block">
          <h4 className="text-xl font-semibold">
            {total > 0
              ? `You gave ${formatCurrency(total)}`
              : `Your ${points.length === 1 ? 'donation was' : 'donations were'} refunded`}
          </h4>
          {total > 0 && goal > 0 && (
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {describeShare(total, goal)}
            </p>
          )}
        </div>
        <ol className="@min-[32.5rem]:flex @min-[32.5rem]:items-start" aria-label="Your donations">
          {earlier && <Earlier {...earlier} lineClass={reached} />}
          {points.map(({ _id, amount, status, paidAt, createdAt }, i) => {
            const isRefunded = status === 'refunded';
            return (
              <Point
                key={_id}
                icon={isRefunded ? X : Check}
                note={isRefunded ? 'Refunded' : formatDate(paidAt ?? createdAt)}
                lineClass={i < points.length - 1 ? reached : toGoal}
                width={i === points.length - 1 ? 'far' : 'short'}
              >
                {formatCurrency(amount)}
              </Point>
            );
          })}
          {goal > 0 && <Goal campaign={campaign} />}
        </ol>
      </div>
    </div>
  );
}

export { MyDonations };
