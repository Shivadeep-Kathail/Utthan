import { CalendarDays, Check, X } from 'lucide-react';
import { PointCircle, PointText } from '@/components/campaigns/TrackPoint';
import { PLEDGE_STATUS } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { cn } from '@/lib/utils';

// How it ended, for the donor and for the organiser. Cancelling isn't always
// done by the donor: it also happens when their account is deactivated
const ENDINGS = {
  collected: {
    donor: 'The organiser marked it as collected.',
    organiser: 'You marked it as collected.',
  },
  released: {
    donor: 'The organiser released it, so others can pledge these items.',
    organiser: 'You released it, so others can pledge these items.',
  },
  cancelled: {
    donor: 'It was cancelled, so others can pledge these items.',
    organiser: 'It was cancelled, so others can pledge these items.',
  },
};

// The line at the left, through the middle of the circles
const DOWN =
  'max-[20rem]:min-h-6 max-[20rem]:pt-0 max-[20rem]:pl-10.5 max-[20rem]:text-left '
  + 'max-[20rem]:before:-top-2 max-[20rem]:before:right-auto max-[20rem]:before:-bottom-8 max-[20rem]:before:left-3.5 max-[20rem]:before:h-auto max-[20rem]:before:w-0.5 '
  + 'max-[20rem]:after:-top-2 max-[20rem]:after:right-auto max-[20rem]:after:-bottom-8 max-[20rem]:after:left-3.5 max-[20rem]:after:h-auto max-[20rem]:after:w-0.5';

function Point({ icon, isReached, children, note }) {
  return (
    <li className="relative z-10 flex w-24 shrink-0 flex-col items-center gap-1.5 text-center max-[20rem]:w-auto max-[20rem]:flex-row max-[20rem]:gap-3 max-[20rem]:text-left">
      <PointCircle icon={icon} isReached={isReached} />
      <div>
        <PointText isReached={isReached} note={note}>{children}</PointText>
      </div>
    </li>
  );
}

/**
 * Where a goods pledge is: pledged, then collected. A released or cancelled
 * one ends there instead. The day the donor prefers is written between them,
 * but isn't a step: nothing happens by itself on that day. When the pledge is
 * finished while it is on the screen, the line fills up to its last point. With
 * very large text on a phone, it goes from top to bottom.
 *
 * - viewer:   'donor' or 'organiser'
 * - children: what this viewer can do now, such as "Cancel pledge"
 */
function PledgeTrack({ pledge, viewer, children }) {
  const { status, createdAt, preferredCollectionDate } = pledge;
  const isOpen = status === 'pledged';
  const ending = ENDINGS[status]?.[viewer];
  const last = isOpen ? PLEDGE_STATUS.collected : PLEDGE_STATUS[status];

  return (
    <div>
      <ol className="flex items-start max-[20rem]:flex-col max-[20rem]:gap-2" aria-label="Where this pledge is">
        <Point icon={Check} isReached note={formatDate(createdAt)}>
          {PLEDGE_STATUS.pledged.label}
        </Point>
        <li
          className={cn(
            'relative min-w-0 flex-1 pt-6 text-center text-xs text-muted-foreground',
            // The line between the two points, and the same in the colour of
            // what is reached. That one grows when the last point is
            'before:absolute before:top-3.5 before:-right-8 before:-left-8 before:h-0.5 before:bg-input',
            'after:absolute after:top-3.5 after:-right-8 after:-left-8 after:h-0.5 after:origin-left after:bg-foreground after:transition-transform after:duration-200',
            isOpen && 'after:scale-x-0',
            DOWN,
          )}
        >
          {preferredCollectionDate && (status === 'pledged' || status === 'collected') && (
            <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5">
              <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Preferred day{' '}
                <span className="whitespace-nowrap">{formatDate(preferredCollectionDate)}</span>
              </span>
            </span>
          )}
        </li>
        <Point
          icon={status === 'collected' ? Check : X}
          isReached={!isOpen}
          note={isOpen ? 'Not yet' : undefined}
        >
          {last.label}
        </Point>
      </ol>
      {ending && <p className="mt-2 text-sm text-muted-foreground">{ending}</p>}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export { PledgeTrack };
