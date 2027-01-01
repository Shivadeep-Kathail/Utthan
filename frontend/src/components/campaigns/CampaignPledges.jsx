import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Inbox, MapPin } from 'lucide-react';
import { markCollected, releasePledge } from '@/api/goodsDonations.api';
import { useCampaignPledges } from '@/hooks/useCampaignPledges';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useQuestion } from '@/hooks/useQuestion';
import { listItems } from '@/utils/donations';
import { waitForDialog } from '@/utils/motion';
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
 * creator may see this: on the campaign page, and in ManagePanel.
 *
 *   chosenId  the pledge to scroll to, when a notification was opened
 *   onChange  called after one was collected or released, so the totals are
 *             loaded again
 */
function CampaignPledges({ campaign, chosenId, onChange }) {
  const { pledges, error, isLoading, reload, showFinished } = useCampaignPledges(campaign);
  const [isExpanded, setIsExpanded] = useState(false);

  // "Try again" goes when it has worked
  const [hasFailed, setHasFailed] = useState(false);
  if (error && !hasFailed) setHasFailed(true);
  const box = useRef(null);
  useLostFocus(box, hasFailed && pledges !== null);

  // "Show all" goes when it is used, so the first of the others gets the focus
  const list = useRef(null);
  useEffect(() => {
    if (isExpanded) list.current.children[SHOWN_FIRST]?.focus();
  }, [isExpanded]);

  const collecting = useQuestion();
  const releasing = useQuestion();
  const [isSaving, setIsSaving] = useState(false);

  // What still had to be collected when it was loaded comes first, and then the
  // newest. So one that was just collected stays where it is
  const [firstStatus, setFirstStatus] = useState({});
  if (pledges?.some(({ _id }) => !firstStatus[_id])) {
    setFirstStatus(
      Object.fromEntries(pledges.map(({ _id, status }) => [_id, firstStatus[_id] ?? status])),
    );
  }
  const getOrder = ({ _id, status }) => ORDER[firstStatus[_id] ?? status];
  const sorted = [...(pledges ?? [])].sort(
    (a, b) => getOrder(a) - getOrder(b) || new Date(b.createdAt) - new Date(a.createdAt),
  );
  const chosenIndex = sorted.findIndex(({ _id }) => _id === chosenId);
  const isShort = !isExpanded && chosenIndex < SHOWN_FIRST;
  const shown = isShort ? sorted.slice(0, SHOWN_FIRST) : sorted;

  const finish = async ({ _id }, request, message) => {
    setIsSaving(true);
    try {
      const { data } = await request(_id);
      toast.success(message);
      // The question closes first, so that the track can be seen moving
      waitForDialog().then(() => {
        showFinished(data.donation);
        onChange();
      });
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
    finish(collecting.about, markCollected, 'Pledge marked as collected.');
  const handleRelease = () =>
    finish(releasing.about, releasePledge, 'Pledge released.');

  if (!pledges && error) {
    return (
      <Notice
        look="error"
        title="The pledges couldn't be loaded"
        action={
          <Button
            variant="outline"
            state={isLoading ? 'sending' : 'idle'}
            sendingLabel="Loading…"
            onClick={reload}
          >
            Try again
          </Button>
        }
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
      <div ref={box} tabIndex={-1} className="rounded-xl">
        <EmptyState icon={Inbox} title="No pledges yet">
          No pledges have been made to this campaign yet.
        </EmptyState>
      </div>
    );
  }

  const count = (status) => pledges.filter((pledge) => pledge.status === status).length;

  return (
    <div ref={box} tabIndex={-1} className="rounded-xl">
      <p className="mb-3 text-sm">
        <span className="font-semibold">{count('pledged')} to collect</span>,{' '}
        {count('collected')} collected, {pledges.length} in all
      </p>

      <div ref={list} className="space-y-3">
        {shown.map((pledge) => (
          <Pledge
            key={pledge._id}
            pledge={pledge}
            isChosen={pledge._id === chosenId}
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
          description={`Do this when you have the goods from ${getDonorName(collecting.about).replace(/\.$/, '')}. They then count as received. You can't undo this.`}
          subject={{ label: 'Pledge', name: listItems(collecting.about.items) }}
          confirmLabel="Yes, mark collected"
          loading={isSaving}
          onConfirm={handleCollect}
        />
      )}
    </div>
  );
}

/** One pledge. `isChosen`: it stands out, and the page goes to it. */
function Pledge({ pledge, isChosen, onCollect, onRelease }) {
  const donorName = getDonorName(pledge);
  const box = useRef(null);
  // Its buttons go when one was used
  useLostFocus(box, pledge.status !== 'pledged');

  useEffect(() => {
    if (!isChosen) return;
    box.current.scrollIntoView({ block: 'center' });
    box.current.focus({ preventScroll: true });
  }, [isChosen]);

  return (
    <article
      ref={box}
      tabIndex={-1}
      aria-current={isChosen ? 'true' : undefined}
      aria-label={`Pledge from ${donorName}`}
      className={cn(
        'grid gap-x-8 gap-y-4 rounded-xl border bg-card p-4 md:grid-cols-2',
        isChosen ? 'border-foreground shadow-[inset_0_0_0_1px_var(--foreground)]' : 'border-border',
      )}
    >
      <div className="min-w-0">
        <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{donorName}</h3>
        <p className="[overflow-wrap:anywhere]">{listItems(pledge.items)}</p>
        {/* The whole address, because somebody has to go there. It is erased
            together with the account of the donor */}
        {pledge.address && (
          <p className="mt-1.5 flex items-start gap-1.5 text-sm text-muted-foreground">
            <MapPin className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="sr-only">Pickup: </span>
              {pledge.address}
            </span>
          </p>
        )}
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
