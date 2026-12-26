import { Link } from 'react-router-dom';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Notice } from '@/components/feedback/Notice';
import { Button, buttonVariants } from '@/components/ui/button';

/** Three in a row. Two on a tablet, where the third would be left alone. */
const GRID = 'campaigns-grid sm:max-[60rem]:[&>:nth-child(3)]:hidden';

/**
 * The newest campaigns without the one at the top of the page. `isEmpty` says
 * that there isn't a single one, also not at the top.
 */
function NewestCampaigns({ campaigns, isEmpty, error, onRetry }) {
  // The only one is at the top already
  if (campaigns?.length === 0 && !isEmpty) return null;

  return (
    <section aria-labelledby="newest-heading">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="newest-heading" className="text-2xl font-semibold">Newest campaigns</h2>
        {campaigns?.length > 0 && (
          <Link to="/campaigns" className="font-semibold underline underline-offset-4 hover:decoration-2">
            See all campaigns
          </Link>
        )}
      </div>

      {error && (
        <Notice
          look="error"
          title="The newest campaigns can't be shown"
          action={<Button variant="outline" onClick={onRetry}>Try again</Button>}
        >
          <p>{error.message}</p>
        </Notice>
      )}
      {isEmpty && (
        <EmptyState
          title="No campaigns yet"
          action={<Link to="/create-campaign" className={buttonVariants()}>Start the first one</Link>}
        >
          Say what people near you need, and others can give it.
        </EmptyState>
      )}
      {!error && !isEmpty && (
        <div className={GRID} aria-busy={!campaigns}>
          {campaigns
            ? campaigns.map((campaign) => <CampaignCard key={campaign._id} campaign={campaign} />)
            : [1, 2, 3].map((number) => <CardSkeleton key={number} />)}
        </div>
      )}
    </section>
  );
}

export { NewestCampaigns };
