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
import { cn } from '@/lib/utils';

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

/** As high as a line of text of the size in `className`. */
function SkeletonLine({ className, width }) {
  return (
    <div className={cn('flex h-[1lh] items-center', className)}>
      <Skeleton className={cn('h-[1em]', width)} />
    </div>
  );
}

/**
 * A bar as long as a text, which nobody sees. It needs a second line where the text
 * does. That depends on the window, but also on the computer: not all draw letters
 * equally wide.
 */
function SkeletonText({ className, children }) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <span className="invisible">{children}</span>
      <Skeleton className="absolute inset-x-0 inset-y-[calc((1lh-1em)/2)]" />
    </div>
  );
}

/** "When" or "Where to come". On phones the answer is below it. */
function SkeletonFact({ children }) {
  return (
    <div className="grid gap-x-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
      <SkeletonLine className="text-sm" width="w-24" />
      <div>{children}</div>
    </div>
  );
}

/**
 * Has the measurements of CampaignHeader, so nothing moves when that is there.
 * Nobody knows yet how long the texts are and what is needed. So this is like a
 * campaign that needs volunteers, with a text of about 300 letters.
 */
function HeaderSkeleton() {
  return (
    <div
      className="appears-late grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
      aria-hidden="true"
    >
      <div className="min-w-0">
        {/* As high as the tag with the status */}
        <SkeletonLine className="h-6 text-sm" width="w-56" />
        <SkeletonLine className="mt-2 text-3xl md:text-4xl" width="w-4/5" />
        {/* Next to each other, or below each other where they don't fit */}
        <div className="mt-2 overflow-x-clip text-sm">
          <div className="-ml-3 flex flex-wrap">
            <SkeletonText className="ml-3">Organised by Firstname Lastname</SkeletonText>
            <SkeletonText className="ml-3">Posted about 1 month ago</SkeletonText>
          </div>
        </div>
        <div className="mt-6 space-y-2">
          <SkeletonFact>
            <SkeletonLine width="w-4/5" />
            {/* The date and the time are too long for one line next to the photo */}
            <SkeletonLine className="max-md:hidden min-[57rem]:hidden" width="w-1/2" />
          </SkeletonFact>
          <SkeletonFact><SkeletonLine width="w-1/2" /></SkeletonFact>
        </div>
        {/* On phones, it is longer than six lines and has "Read all" below it.
            The two margins between the boxes don't add up, so this is both */}
        <Skeleton className="mt-6 h-[6lh] w-full max-md:mb-16 lg:h-[4lh]" />
        {/* "Contact the organiser" */}
        <Skeleton className="mt-4 h-11 w-56 max-w-full" />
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
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="mt-6 h-20 w-full" />
        <Skeleton className="mt-6 h-20 w-full" />
      </div>
    </div>
  );
}

export default CampaignDetailPage;
