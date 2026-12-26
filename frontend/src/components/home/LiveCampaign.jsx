import { useCallback, useMemo, useState } from 'react';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { useLiveProgress } from '@/context/live';
import { pickNeed, withProgress } from '@/utils/campaigns';

/**
 * A short card whose numbers and stitches change while somebody gives. It keeps
 * showing the same need until that is complete, although another one may be
 * further from its goal by then. When the campaign closes, `onClosed` gets its
 * slug.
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

  const [kept, setKept] = useState();
  const need = pickNeed(latest, kept).shown?.key;
  if (need !== kept) setKept(need);

  return <CampaignCard campaign={latest} keptNeed={need} isShort />;
}

export { LiveCampaign };
