import { useEffect, useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';
import { cn } from '@/lib/utils';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { formatLabel, formatShortDate } from '@/utils/format';

/** What happened to it: its status, and that it was deleted. */
function StatusTags({ campaign }) {
  const { label, tone } = CAMPAIGN_STATUS[campaign.status] ?? CAMPAIGN_STATUS.pending;
  return (
    <>
      <StatusTag tone={tone}>{label}</StatusTag>
      {campaign.isDeleted && <StatusTag tone="error">Deleted</StatusTag>}
    </>
  );
}

/**
 * The campaigns to choose from. They stand on the page without boxes, and only
 * the open one has a fill and a semibold title. It stays in view, also when it
 * was opened with a key.
 *
 * - open:       the one whose review is on the screen, or null
 * - leavingId:  one that fades out, because it was just decided
 * - hasStatus:  the tab doesn't already say what status they have
 */
function CampaignQueue({ campaigns, open, leavingId, hasStatus, onOpen, className }) {
  const list = useRef(null);
  const openId = open?._id;
  useEffect(() => {
    if (!openId) return;
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [openId]);

  return (
    // The room at the sides is for the focus outlines, which would be cut off
    <ul ref={list} aria-label="Campaigns" className={cn('-m-1 space-y-1 p-1', className)}>
      {campaigns.map((campaign) => (
        <li key={campaign._id} className="relative">
          <button
            data-campaign={campaign._id}
            type="button"
            aria-current={campaign._id === openId || undefined}
            onClick={() => onOpen(campaign)}
            className={cn(
              'group block w-full cursor-pointer scroll-my-24 rounded-lg px-4 py-3 text-left transition-opacity duration-200 aria-[current]:bg-accent',
              campaign._id === leavingId && 'opacity-0',
            )}
          >
            {/* A fill on hover would look like the open one */}
            <span className="block truncate underline-offset-4 group-hover:underline group-aria-[current]:font-semibold">
              <span className="sr-only">Review </span>
              {campaign.title}
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {formatLabel(campaign.type)} · {formatShortDate(campaign.createdAt)}
            </span>
            {hasStatus && (
              <span className="mt-1.5 flex flex-wrap gap-2"><StatusTags campaign={campaign} /></span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The shape of the queue, and beside it of a review. */
function QueueSkeleton({ className }) {
  return (
    <div className={cn('appears-late', className)} aria-busy="true">
      <div className="space-y-1">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="space-y-2 px-4 py-3">
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        ))}
      </div>
      <div className="hidden space-y-4 pt-1.5 min-[60rem]:block">
        <Skeleton className="h-8 w-3/5" />
        <Skeleton className="h-11 w-4/5" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}

export { CampaignQueue, QueueSkeleton, StatusTags };
