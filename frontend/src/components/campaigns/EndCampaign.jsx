import { useState } from 'react';
import { toast } from 'sonner';
import { CircleStop } from 'lucide-react';
import { endCampaign } from '@/api/campaigns.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { asksFor } from '@/utils/needs';

/** What happens to what was already promised, for what this campaign asks. */
const getConsequences = (campaign) =>
  [
    "Nobody can take part any more, and you can't open it again.",
    asksFor(campaign, 'goods') && 'You can still collect the goods that were already pledged.',
    asksFor(campaign, 'people') && 'Everyone who joined will be told.',
  ]
    .filter(Boolean)
    .join(' ');

/**
 * A button for creators to end their own campaign, for example after the
 * event. Shows nothing when the campaign isn't active. `onEnded` is called when
 * it should be loaded again, also when it turned out to have ended already.
 */
function EndCampaign({ campaign, onEnded, className }) {
  const [isAsking, setIsAsking] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  if (campaign.status !== 'active') return null;

  const end = async () => {
    setIsEnding(true);
    try {
      await endCampaign(campaign.slug);
      toast.success(`"${campaign.title}" has ended. Thank you for organizing it!`);
    } catch (err) {
      toast.error(err.message);
    }
    setIsEnding(false);
    setIsAsking(false);
    onEnded();
  };

  return (
    <>
      <Button variant="outline" className={className} onClick={() => setIsAsking(true)}>
        <CircleStop className="size-4" aria-hidden="true" />
        End campaign
      </Button>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title="End this campaign?"
        description={getConsequences(campaign)}
        subject={{ label: 'Campaign', name: campaign.title }}
        confirmLabel="End campaign"
        cancelLabel="Keep it open"
        look="strong"
        loading={isEnding}
        onConfirm={end}
      />
    </>
  );
}

export { EndCampaign };
