import { useState } from 'react';
import { toast } from 'sonner';
import { cancelPledge } from '@/api/goodsDonations.api';
import { useQuestion } from '@/hooks/useQuestion';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { PledgeTrack } from '@/components/campaigns/PledgeTrack';
import { Button } from '@/components/ui/button';
import { listItems } from '@/utils/donations';

/**
 * The visitor's own pledges for this campaign, with a button to cancel them.
 * `onChange` is called when the campaign and the pledges should be loaded again.
 */
function MyPledges({ pledges, onChange }) {
  const question = useQuestion();
  const [isCancelling, setIsCancelling] = useState(false);

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      await cancelPledge(question.about._id);
      toast.success('Pledge cancelled.');
      return true;
    } catch (err) {
      toast.error(err?.message ?? 'Failed to cancel pledge.');
      return false;
    } finally {
      setIsCancelling(false);
      question.close();
      // Also after an error: it may have been collected in the meantime
      onChange();
    }
  };

  if (pledges.length === 0) return null;

  return (
    <div className="mt-4">
      <h4 className="text-base font-semibold">Your pledges</h4>
      <ul className="mt-2 grid gap-3 md:grid-cols-2">
        {pledges.map((pledge) => (
          <li key={pledge._id} className="min-w-0 rounded-xl border border-border bg-card p-4">
            <p className="mb-3 font-semibold [overflow-wrap:anywhere]">{listItems(pledge.items)}</p>
            <PledgeTrack pledge={pledge} viewer="donor">
              {pledge.status === 'pledged' && (
                <Button variant="outline" size="sm" onClick={() => question.ask(pledge)}>
                  Cancel pledge
                </Button>
              )}
            </PledgeTrack>
          </li>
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
    </div>
  );
}

export { MyPledges };
