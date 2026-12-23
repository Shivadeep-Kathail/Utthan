import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle, Calendar, CheckCircle2, Inbox, MapPin, PackageOpen, RefreshCw, User,
} from 'lucide-react';
import { markCollected, releasePledge } from '@/api/goodsDonations.api';
import { useCampaignPledges } from '@/hooks/useCampaignPledges';
import { listItems, PLEDGE_STATUS } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

const SHOWN_FIRST = 10;
const ORDER = { pledged: 0, collected: 1, released: 2, cancelled: 2 };

const getDonorName = (pledge) => pledge.donor?.name || 'Anonymous donor';

/**
 * Who pledged what for a goods campaign, and where to collect it. Only its
 * creator may see this: on the campaign page, and in ManageCampaignDialog.
 *
 *   chosenId  the pledge to scroll to, when a notification was opened
 *   onChange  called after one was collected or released, so the totals are
 *             loaded again
 */
function CampaignPledges({ campaign, chosenId, onChange }) {
  const { pledges, error, reload, showStatus } = useCampaignPledges(campaign);
  const [isExpanded, setIsExpanded] = useState(false);
  // The pledge to confirm
  const [toCollect, setToCollect] = useState(null);
  const [toRelease, setToRelease] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // What still has to be collected comes first, and then the newest
  const sorted = [...(pledges ?? [])].sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] || new Date(b.createdAt) - new Date(a.createdAt),
  );
  const chosenIndex = sorted.findIndex(({ _id }) => _id === chosenId);
  const isChosenShown = chosenIndex !== -1;
  const isShort = !isExpanded && chosenIndex < SHOWN_FIRST;
  const shown = isShort ? sorted.slice(0, SHOWN_FIRST) : sorted;

  const chosen = useRef(null);
  useEffect(() => {
    if (!isChosenShown) return;
    // Straight there. The site scrolls smoothly, which is slow on a long page
    chosen.current.scrollIntoView({ block: 'center', behavior: 'instant' });
    chosen.current.focus({ preventScroll: true });
  }, [chosenId, isChosenShown]);

  const finish = async ({ _id }, status, request, message) => {
    setIsSaving(true);
    try {
      await request(_id);
      showStatus(_id, status);
      toast.success(message);
      onChange();
    } catch (err) {
      toast.error(err?.message ?? 'Failed to change the pledge.');
      // The donor cancelled it, or it was finished in another tab
      if (err?.status === 409) reload();
    } finally {
      setIsSaving(false);
      setToCollect(null);
      setToRelease(null);
    }
  };
  const handleCollect = () =>
    finish(toCollect, 'collected', markCollected, 'Pledge marked as collected.');
  const handleRelease = () =>
    finish(toRelease, 'released', releasePledge, 'Pledge released.');

  if (!pledges && error) {
    return (
      <div className="manage-empty-state" role="alert">
        <AlertCircle className="size-8 text-destructive" aria-hidden="true" />
        <p className="text-sm text-destructive">{error.message}</p>
        <Button variant="outline" size="sm" onClick={reload}>
          <RefreshCw className="size-3.5 mr-1" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  if (!pledges) {
    return (
      <div className="space-y-3 py-2" aria-busy="true">
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    );
  }

  if (pledges.length === 0) {
    return (
      <div className="manage-empty-state">
        <Inbox className="size-8 text-muted-foreground/50" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          No pledges have been made to this campaign yet.
        </p>
      </div>
    );
  }

  const count = (status) => pledges.filter((pledge) => pledge.status === status).length;

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        <span>
          <strong>{pledges.length}</strong> total pledge{pledges.length !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-3">
          <span className="font-medium text-primary">{count('pledged')} pending collection</span>
          <span>·</span>
          <span>{count('collected')} collected</span>
        </div>
      </div>

      <div className="space-y-3">
        {shown.map((pledge) => (
          <Pledge
            key={pledge._id}
            pledge={pledge}
            chosenRef={pledge._id === chosenId ? chosen : null}
            onCollect={() => setToCollect(pledge)}
            onRelease={() => setToRelease(pledge)}
          />
        ))}
      </div>
      {shown.length < sorted.length && (
        <Button variant="outline" size="sm" onClick={() => setIsExpanded(true)}>
          Show all {sorted.length} pledges
        </Button>
      )}

      {toRelease && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setToRelease(null); }}
          title="Release this pledge?"
          description={`Do this when the goods will not be handed over. Others can pledge the items then, and ${getDonorName(toRelease)} is told. You can't undo this.`}
          subject={{ label: 'Pledge', name: listItems(toRelease.items) }}
          confirmLabel="Release pledge"
          destructive
          loading={isSaving}
          onConfirm={handleRelease}
        />
      )}

      <Dialog
        open={toCollect !== null}
        onOpenChange={(open) => { if (!open) setToCollect(null); }}
        isBusy={isSaving}
      >
        {toCollect && (
          <DialogContent className="z-[60] sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Mark Pledge Collected</DialogTitle>
              <DialogDescription>
                Are you sure you want to mark this pledge from{' '}
                <strong>{getDonorName(toCollect)}</strong> as collected?
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-1.5 rounded-lg bg-muted/60 p-3 text-xs break-words">
              <p className="font-semibold text-foreground">Items to collect:</p>
              <p className="text-muted-foreground">
                {listItems(toCollect.items)}
              </p>
              <p className="border-t border-border pt-1 text-muted-foreground">
                Pickup address: {toCollect.address}
              </p>
            </div>

            <DialogFooter>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setToCollect(null)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleCollect} loading={isSaving}>
                Yes, mark collected
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

/** One pledge. `chosenRef` is only given to the one that should stand out. */
function Pledge({ pledge, chosenRef, onCollect, onRelease }) {
  const status = PLEDGE_STATUS[pledge.status] ?? PLEDGE_STATUS.pledged;
  const donorName = getDonorName(pledge);

  return (
    <article
      ref={chosenRef}
      tabIndex={chosenRef ? -1 : undefined}
      aria-current={chosenRef ? 'true' : undefined}
      aria-label={`Pledge from ${donorName}`}
      className={`manage-card flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5 ${chosenRef ? 'manage-card--chosen' : ''}`}
    >
      {/* Donor and status */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <User className="size-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground">{donorName}</h3>
            <span className="text-xs text-muted-foreground">
              Pledged {formatDate(pledge.createdAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`donations-status ${status.className}`}>{status.label}</span>
          {pledge.status === 'pledged' && (
            <>
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onRelease}>
                <PackageOpen className="size-3.5 mr-1" aria-hidden="true" />
                Release
              </Button>
              <Button size="sm" className="h-7 px-2.5 text-xs" onClick={onCollect}>
                <CheckCircle2 className="size-3.5 mr-1" aria-hidden="true" />
                Mark collected
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Items */}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {pledge.items.map(({ item, quantity }, i) => (
          <span
            key={i}
            className="inline-flex min-w-0 items-center rounded-full border border-border/50 bg-muted px-2 py-0.5 text-xs font-medium text-foreground [overflow-wrap:anywhere]"
          >
            {quantity} × {item}
          </span>
        ))}
      </div>

      {/* Where and when. The whole address, because somebody has to go there */}
      <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-1.5">
          <MapPin className="mt-px size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <strong>Pickup:</strong> {pledge.address}
          </span>
        </div>
        <div className="flex items-start gap-1.5">
          <Calendar className="mt-px size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
          <span>
            <strong>Preferred date:</strong> {formatDate(pledge.preferredCollectionDate)}
          </span>
        </div>
      </div>
    </article>
  );
}

export { CampaignPledges };
