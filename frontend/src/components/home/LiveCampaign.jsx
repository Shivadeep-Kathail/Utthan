import { useMemo, useState } from 'react';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { useLiveProgress } from '@/context/live';
import { withProgress } from '@/utils/campaigns';

/** A short card whose numbers and stitches change while somebody gives. */
function LiveCampaign({ campaign }) {
  const [progress, setProgress] = useState(null);
  useLiveProgress(campaign.slug, setProgress);
  const latest = useMemo(
    () => (progress ? withProgress(campaign, progress) : campaign),
    [campaign, progress],
  );

  return <CampaignCard campaign={latest} isShort />;
}

export { LiveCampaign };
