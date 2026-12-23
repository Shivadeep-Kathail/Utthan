import { useState } from 'react';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { cancelPledge } from '@/api/goodsDonations.api';

/**
 * The visitor's own pledges for this campaign, with a button to cancel them.
 * `onChange` is called when the campaign and the pledges should be loaded again.
 */
function MyPledges({ pledges, onChange }) {
  const [cancelling, setCancelling] = useState(null); // id of a pledge

  const handleCancel = async (id) => {
    setCancelling(id);
    try {
      await cancelPledge(id);
      toast.success('Pledge cancelled.');
    } catch (err) {
      toast.error(err?.message ?? 'Failed to cancel pledge.');
    } finally {
      setCancelling(null);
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
                {pledge.items?.map((pi) => `${pi.quantity} × ${pi.item}`).join(', ')}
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
                  disabled={cancelling === pledge._id}
                  onClick={() => handleCancel(pledge._id)}
                >
                  {cancelling === pledge._id ? 'Cancelling…' : 'Cancel pledge'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

export { MyPledges };
