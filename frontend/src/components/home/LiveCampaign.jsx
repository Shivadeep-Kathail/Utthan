import { useCallback, useMemo, useState } from 'react';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { useLiveProgress } from '@/context/live';
import { withProgress } from '@/utils/campaigns';

/**
 * A short card whose numbers and stitches change while somebody gives. When the
 * campaign closes, `onClosed` gets its slug.
 */
function LiveCampaign({ campaign, onClosed }) {
  const [progress, setProgress] = useState(null);
  const receive = useCallback((latest) => {
    if (latest.status === 'closed') onClosed(latest.slug);
    else setProgress(latest);
  }, [onClosed]);
  useLiveProgress(campaign.slug, receive);
  const latest = useMemo(
    () => (progress ? withProgress(campaign, progress) : campaign),
    [campaign, progress],
  );

  return <CampaignCard campaign={latest} isShort />;
}

export { LiveCampaign };
