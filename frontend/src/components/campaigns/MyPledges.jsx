import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { cancelPledge } from '@/api/goodsDonations.api';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useQuestion } from '@/hooks/useQuestion';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { PledgeTrack } from '@/components/campaigns/PledgeTrack';
import { Button } from '@/components/ui/button';
import { listItems } from '@/utils/donations';
import { waitForDialog } from '@/utils/motion';

/**
 * Pledges of the person who is logged in, each with its track and a button to
 * cancel it.
 *
 * - onChange:    after one was cancelled, or couldn't be: it may have been
 *                collected in the meantime. Gets the pledge as it is now, or
 *                nothing when they should be loaded again
 * - renderAbove: a line above each one, such as its campaign. Gets the pledge
 */
function PledgeCards({ pledges, onChange, renderAbove, ref }) {
  const question = useQuestion();
  const [isCancelling, setIsCancelling] = useState(false);

  const handleCancel = async () => {
    const pledge = question.about;
    setIsCancelling(true);
    try {
      await cancelPledge(pledge._id);
      toast.success('Pledge cancelled.');
      // The question closes first, so that the track can be seen
      waitForDialog().then(() => onChange({ ...pledge, status: 'cancelled' }));
      return true;
    } catch (err) {
      toast.error(err?.message ?? 'Failed to cancel pledge.');
      onChange();
      return false;
    } finally {
      setIsCancelling(false);
      question.close();
    }
  };

  return (
    <>
      <ul ref={ref} className="grid gap-3 md:grid-cols-2">
        {pledges.map((pledge) => (
          <PledgeCard
            key={pledge._id}
            pledge={pledge}
            above={renderAbove?.(pledge)}
            onCancel={() => question.ask(pledge)}
          />
        ))}
      </ul>

      <ConfirmDialog
        open={question.isOpen}
        onOpenChange={(open) => { if (!open) question.close(); }}
        title="Cancel this pledge?"
        description="Others can pledge these items then. You can't undo this, but you can pledge again."
        subject={{ label: 'Pledge', name: listItems(question.about?.items) }}
        confirmLabel="Cancel pledge"
        cancelLabel="Keep pledge"
        look="strong"
        loading={isCancelling}
        onConfirm={handleCancel}
      />
    </>
  );
}

function PledgeCard({ pledge, above, onCancel }) {
  const isOpen = pledge.status === 'pledged';
  // The button goes when it was used
  const box = useRef(null);
  useLostFocus(box, !isOpen);

  return (
    <li ref={box} tabIndex={-1} className="min-w-0 rounded-xl border border-border bg-card p-4">
      {above}
      <p className="mb-3 font-semibold [overflow-wrap:anywhere]">{listItems(pledge.items)}</p>
      <PledgeTrack pledge={pledge} viewer="donor">
        {isOpen && (
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel pledge
          </Button>
        )}
      </PledgeTrack>
    </li>
  );
}

/** The visitor's own pledges for the campaign that is open. */
function MyPledges({ pledges, onChange }) {
  if (pledges.length === 0) return null;
  return (
    <div className="mt-4">
      <h4 className="mb-2 text-base font-semibold">Your pledges</h4>
      <PledgeCards pledges={pledges} onChange={onChange} />
    </div>
  );
}

export { MyPledges, PledgeCards };
