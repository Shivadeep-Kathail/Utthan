import { CalendarDays, Check, X } from 'lucide-react';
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

function Point({ icon: Icon, isReached, children, note }) {
  return (
    <li className="relative z-10 flex w-24 shrink-0 flex-col items-center text-center">
      <span
        className={cn(
          'mb-1.5 flex size-7.5 items-center justify-center rounded-full border-2',
          isReached
            ? 'border-foreground bg-foreground text-background'
            : 'border-input bg-card',
        )}
      >
        {isReached && <Icon className="size-4" strokeWidth={3} aria-hidden="true" />}
      </span>
      <span className={cn('text-sm', isReached && 'font-semibold')}>{children}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </li>
  );
}

/**
 * Where a goods pledge is: pledged, then collected. A released or cancelled
 * one ends there instead. The day the donor prefers is written between them,
 * but isn't a step: nothing happens by itself on that day.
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
      <ol className="flex items-start" aria-label="Where this pledge is">
        <Point icon={Check} isReached note={formatDate(createdAt)}>
          {PLEDGE_STATUS.pledged.label}
        </Point>
        <li
          className={cn(
            'relative min-w-0 flex-1 pt-6 text-center text-xs text-muted-foreground',
            // The line between the two points
            'before:absolute before:top-3.5 before:-right-8 before:-left-8 before:h-0.5',
            isOpen ? 'before:bg-input' : 'before:bg-foreground',
          )}
        >
          {preferredCollectionDate && (status === 'pledged' || status === 'collected') && (
            <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5">
              <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
              <span>Preferred day {formatDate(preferredCollectionDate)}</span>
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
