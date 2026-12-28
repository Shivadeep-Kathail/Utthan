import { useCallback, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCampaign } from '@/hooks/useCampaign';
import { useHeld } from '@/hooks/useHeld';
import { usePageTitle } from '@/hooks/usePageChange';
import { canStillGive } from '@/utils/campaigns';
import { asksFor, listNeeds } from '@/utils/needs';
import { recallOpened } from '@/utils/openedCampaign';
import { CampaignHeader } from '@/components/campaigns/CampaignHeader';
import { CampaignNeeds } from '@/components/campaigns/CampaignNeeds';
import { CampaignNotice } from '@/components/campaigns/CampaignNotice';
import { CampaignPhotos } from '@/components/campaigns/CampaignPhotos';
import { CampaignPledges } from '@/components/campaigns/CampaignPledges';
import { PageError } from '@/components/feedback/PageError';
import { JumpButton } from '@/components/layout/JumpButton';
import { Skeleton } from '@/components/ui/skeleton';

/** Starts afresh for every campaign, so nothing of the last one stays. */
function CampaignDetailPage() {
  // As the server writes it, also when someone typed capitals
  const slug = useParams().slug.toLowerCase();
  return <CampaignDetail key={slug} slug={slug} />;
}

/**
 * One campaign: what it is about, what it needs, and where visitors give it
 * (see CampaignNeeds). The totals change by themselves, see useCampaign.
 *
 * The creator can end the campaign here, and also sees the pledges of goods. A
 * notification about one links to it with ?pledge= and its id.
 *
 * Opened from its card in a list, the top of the page is there at once.
 */
function CampaignDetail({ slug }) {
  const { user, isLoading: isLoadingUser } = useAuth();
  const [searchParams] = useSearchParams();
  const { campaign: latest, isLoading, error, reload, refresh, liveStart } = useCampaign(slug);
  const [opened] = useState(() => recallOpened(slug));
  usePageTitle((latest ?? opened)?.title);
  const needs = useRef(null);
  const needsHeading = useRef(null);

  // The gift that completes a campaign also closes it. The page shows that
  // after the thank-you, see useGift
  const [giftCount, setGiftCount] = useState(0);
  const status = useHeld(latest?.status, giftCount > 0);
  const holdStatus = useCallback(() => {
    let isHeld = true;
    setGiftCount((count) => count + 1);
    return () => {
      if (isHeld) setGiftCount((count) => count - 1);
      isHeld = false;
    };
  }, []);

  // Without the user it isn't clear who may do what on the page
  if (isLoading || isLoadingUser) {
    return (
      <Page>
        {opened ? <CampaignHeader campaign={opened} /> : <HeaderSkeleton />}
        <NeedsSkeleton />
      </Page>
    );
  }
  if (error) return <PageError isPage error={error} onRetry={reload} />;
  if (!latest) return <PageError isPage error="Campaign not found." />;

  const campaign = { ...latest, status };
  const isCreator = Boolean(user) && user._id === campaign.creator?._id;
  const canHelp =
    !isCreator && listNeeds(campaign).some((need) => canStillGive(campaign, need));

  return (
    <Page>
      <CampaignHeader campaign={campaign} />

      <div className="mt-10">
        <CampaignNotice campaign={campaign} isCreator={isCreator} onEnded={refresh} />
        <CampaignNeeds
          ref={needs}
          headingRef={needsHeading}
          campaign={campaign}
          isCreator={isCreator}
          refresh={refresh}
          holdStatus={holdStatus}
          liveStart={liveStart}
        />
      </div>

      {asksFor(campaign, 'goods') && isCreator && (
        <section aria-labelledby="pledges" className="mt-14 border-t border-border pt-8">
          <h2 id="pledges" className="text-2xl font-semibold">Pledges</h2>
          <p className="mb-4 text-sm text-muted-foreground">Visitors don't see this list.</p>
          <CampaignPledges
            campaign={campaign}
            chosenId={searchParams.get('pledge')}
            onChange={refresh}
          />
        </section>
      )}

      {campaign.images?.length > 0 && <CampaignPhotos campaign={campaign} />}
      {canHelp && (
        <JumpButton section={needs} target={needsHeading} className="md:hidden">
          Ways to help
        </JumpButton>
      )}
    </Page>
  );
}

function Page({ children }) {
  return (
    <article>
      <Link
        to="/campaigns"
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All campaigns
      </Link>
      {children}
    </article>
  );
}

// The shapes of both parts of the page, while a campaign is loading

function HeaderSkeleton() {
  return (
    <div
      className="appears-late grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
      aria-hidden="true"
    >
      <div>
        <Skeleton className="h-5 w-56" />
        <Skeleton className="mt-3 h-10 w-4/5" />
        <Skeleton className="mt-4 h-5 w-3/5" />
        <Skeleton className="mt-6 h-32 w-full" />
      </div>
      <Skeleton className="aspect-4/3 w-full rounded-[14px]" />
    </div>
  );
}

function NeedsSkeleton() {
  return (
    <div className="mt-10 min-h-[40vh]" role="status">
      <span className="sr-only">Loading campaign…</span>
      <div className="appears-late border-t border-border pt-8" aria-hidden="true">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-6 h-20 w-full" />
        <Skeleton className="mt-6 h-20 w-full" />
      </div>
    </div>
  );
}

export default CampaignDetailPage;
