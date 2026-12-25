import { useState } from 'react';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { cancelPledge } from '@/api/goodsDonations.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { listItems } from '@/utils/donations';

/**
 * The visitor's own pledges for this campaign, with a button to cancel them.
 * `onChange` is called when the campaign and the pledges should be loaded again.
 */
function MyPledges({ pledges, onChange }) {
  const [toCancel, setToCancel] = useState(null); // the pledge to confirm
  const [isCancelling, setIsCancelling] = useState(false);

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      await cancelPledge(toCancel._id);
      toast.success('Pledge cancelled.');
    } catch (err) {
      toast.error(err?.message ?? 'Failed to cancel pledge.');
    } finally {
      setIsCancelling(false);
      setToCancel(null);
      // Also after an error: it may have been collected in the meantime
      onChange();
    }
  };

  if (pledges.length === 0) return null;

  return (
    <>
      <span className="pledge-section-heading">Your pledges</span>
      <div className="pledge-list">
        {pledges.map((pledge) => (
          <div key={pledge._id} className="pledge-card">
            <div className="pledge-card-header">
              <span className="pledge-card-items">
                {listItems(pledge.items)}
              </span>
              <span className={`pledge-card-status pledge-card-status--${pledge.status}`}>
                {pledge.status}
              </span>
            </div>
            <span className="pledge-card-meta">
              {pledge.createdAt && formatDistanceToNow(new Date(pledge.createdAt), { addSuffix: true })}
            </span>
            {pledge.status === 'pledged' && (
              <div className="pledge-card-actions">
                <button
                  type="button"
                  className="pledge-card-action pledge-card-action--cancel"
                  onClick={() => setToCancel(pledge)}
                >
                  Cancel pledge
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {toCancel && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setToCancel(null); }}
          title="Cancel this pledge?"
          description="Others can pledge these items then. You can't undo this, but you can pledge again."
          subject={{ label: 'Pledge', name: listItems(toCancel.items) }}
          confirmLabel="Cancel pledge"
          cancelLabel="Keep pledge"
          look="strong"
          loading={isCancelling}
          onConfirm={handleCancel}
        />
      )}
    </>
  );
}

export { MyPledges };
