import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Inbox, MapPin } from 'lucide-react';
import { markCollected, releasePledge } from '@/api/goodsDonations.api';
import { useCampaignPledges } from '@/hooks/useCampaignPledges';
import { useQuestion } from '@/hooks/useQuestion';
import { listItems } from '@/utils/donations';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { PledgeTrack } from '@/components/campaigns/PledgeTrack';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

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
  const collecting = useQuestion();
  const releasing = useQuestion();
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
    chosen.current.scrollIntoView({ block: 'center' });
    chosen.current.focus({ preventScroll: true });
  }, [chosenId, isChosenShown]);

  const finish = async ({ _id }, status, request, message) => {
    setIsSaving(true);
    try {
      await request(_id);
      showStatus(_id, status);
      toast.success(message);
      onChange();
      return true;
    } catch (err) {
      toast.error(err?.message ?? 'Failed to change the pledge.');
      // The donor cancelled it, or it was finished in another tab
      if (err?.status === 409) reload();
      return false;
    } finally {
      setIsSaving(false);
      collecting.close();
      releasing.close();
    }
  };
  const handleCollect = () =>
    finish(collecting.about, 'collected', markCollected, 'Pledge marked as collected.');
  const handleRelease = () =>
    finish(releasing.about, 'released', releasePledge, 'Pledge released.');

  if (!pledges && error) {
    return (
      <Notice
        look="error"
        title="The pledges couldn't be loaded"
        action={<Button variant="outline" onClick={reload}>Try again</Button>}
      >
        {error.message}
      </Notice>
    );
  }

  if (!pledges) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (pledges.length === 0) {
    return (
      <EmptyState icon={Inbox} title="No pledges yet">
        No pledges have been made to this campaign yet.
      </EmptyState>
    );
  }

  const count = (status) => pledges.filter((pledge) => pledge.status === status).length;

  return (
    <div>
      <p className="mb-3 text-sm">
        <span className="font-semibold">{count('pledged')} to collect</span>,{' '}
        {count('collected')} collected, {pledges.length} in all
      </p>

      <div className="space-y-3">
        {shown.map((pledge) => (
          <Pledge
            key={pledge._id}
            pledge={pledge}
            chosenRef={pledge._id === chosenId ? chosen : null}
            onCollect={() => collecting.ask(pledge)}
            onRelease={() => releasing.ask(pledge)}
          />
        ))}
      </div>
      {shown.length < sorted.length && (
        <Button variant="outline" className="mt-3" onClick={() => setIsExpanded(true)}>
          Show all {sorted.length} pledges
        </Button>
      )}

      {releasing.about && (
        <ConfirmDialog
          open={releasing.isOpen}
          onOpenChange={(open) => { if (!open) releasing.close(); }}
          title="Release this pledge?"
          description={`Do this when the goods will not be handed over. Others can pledge the items then, and ${getDonorName(releasing.about)} is told. You can't undo this.`}
          subject={{ label: 'Pledge', name: listItems(releasing.about.items) }}
          confirmLabel="Release pledge"
          look="strong"
          loading={isSaving}
          onConfirm={handleRelease}
        />
      )}
      {collecting.about && (
        <ConfirmDialog
          open={collecting.isOpen}
          onOpenChange={(open) => { if (!open) collecting.close(); }}
          title="Mark pledge collected?"
          description={`Do this when you have the goods from ${getDonorName(collecting.about)}. They then count as received. You can't undo this.`}
          subject={{ label: 'Pledge', name: listItems(collecting.about.items) }}
          confirmLabel="Yes, mark collected"
          loading={isSaving}
          onConfirm={handleCollect}
        />
      )}
    </div>
  );
}

/** One pledge. `chosenRef` is only given to the one that should stand out. */
function Pledge({ pledge, chosenRef, onCollect, onRelease }) {
  const donorName = getDonorName(pledge);

  return (
    <article
      ref={chosenRef}
      tabIndex={chosenRef ? -1 : undefined}
      aria-current={chosenRef ? 'true' : undefined}
      aria-label={`Pledge from ${donorName}`}
      className={cn(
        'grid gap-x-8 gap-y-4 rounded-xl border bg-card p-4 md:grid-cols-2',
        chosenRef ? 'border-foreground shadow-[inset_0_0_0_1px_var(--foreground)]' : 'border-border',
      )}
    >
      <div className="min-w-0">
        <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{donorName}</h3>
        <p className="[overflow-wrap:anywhere]">{listItems(pledge.items)}</p>
        {/* The whole address, because somebody has to go there */}
        <p className="mt-1.5 flex items-start gap-1.5 text-sm text-muted-foreground">
          <MapPin className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="sr-only">Pickup: </span>
            {pledge.address}
          </span>
        </p>
      </div>
      <PledgeTrack pledge={pledge} viewer="organiser">
        {pledge.status === 'pledged' && (
          <>
            <Button variant="outline" size="sm" onClick={onRelease}>Release</Button>
            <Button size="sm" onClick={onCollect}>Mark collected</Button>
          </>
        )}
      </PledgeTrack>
    </article>
  );
}

export { CampaignPledges };
