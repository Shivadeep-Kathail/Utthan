import { useMemo } from 'react';
import { Hero } from '@/components/home/Hero';
import { NewestCampaigns } from '@/components/home/NewestCampaigns';
import { StatsBar } from '@/components/home/StatsBar';
import { WaysToHelp } from '@/components/home/WaysToHelp';
import { useNewestCampaigns } from '@/hooks/useNewestCampaigns';
import { pickFurthest } from '@/utils/campaigns';

/**
 * The home page: say what you have, see one campaign as it is right now, or
 * choose a way to help. No campaign is on it twice.
 */
function HomePage() {
  const { campaigns, error, retry, leaveOut } = useNewestCampaigns();
  const first = useMemo(() => pickFurthest(campaigns ?? []), [campaigns]);

  return (
    <div className="space-y-12 pb-10 md:space-y-16">
      <Hero campaign={first} isLoading={!campaigns && !error} onClosed={leaveOut} />
      <StatsBar />
      <WaysToHelp />
      <NewestCampaigns
        campaigns={campaigns?.filter((campaign) => campaign !== first)}
        isEmpty={campaigns?.length === 0}
        error={error}
        onRetry={retry}
      />
    </div>
  );
}

export default HomePage;
