import { useCallback, useEffect, useState } from 'react';
import { SearchX } from 'lucide-react';
import { getCampaigns } from '@/api/campaigns.api';
import { Pager } from '@/components/admin/Pager';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { ResultBar } from '@/components/campaigns/ResultBar';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageError } from '@/components/feedback/PageError';
import { Button } from '@/components/ui/button';

const PAGE_LIMIT = 12;

/**
 * Every public campaign that matches the filters, page by page. While others
 * are loading, the last ones stay and are dimmed.
 *
 * `bar` is for the ResultBar. `onTotal` hears how many there are.
 */
function AllCampaigns({
  filters, bar, sort, page, onPageChange, onTotal,
}) {
  const { type, category, tag } = filters;
  const [found, setFound] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((number) => number + 1), []);

  // When the filters change before an answer arrives, that answer is ignored,
  // so it can't replace newer campaigns
  useEffect(() => {
    let ignore = false;
    setIsLoading(true);
    setError(null);

    getCampaigns({
      page,
      limit: PAGE_LIMIT,
      sort,
      ...(type && { type }),
      ...(category && { category }),
      ...(tag && { tags: tag }),
    })
      .then(({ data, total, totalPages }) => {
        if (ignore) return;
        if (page > 1 && page > totalPages) {
          // There are fewer pages now, or the number was typed
          onPageChange(totalPages);
          return;
        }
        setFound({ campaigns: data.campaigns, page, total, totalPages });
        onTotal(total);
        setIsLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        setFound(null);
        onTotal(null);
        setError(err);
        setIsLoading(false);
      });

    return () => { ignore = true; };
  }, [type, category, tag, sort, page, attempt, onPageChange, onTotal]);

  // Next to the chosen filters it is not wider than a number
  let text = <>Loading<span className="min-[60rem]:sr-only"> campaigns</span>…</>;
  if (found) text = `${found.total} ${found.total === 1 ? 'campaign' : 'campaigns'}`;
  if (error) text = 'No campaigns loaded';

  return (
    <section aria-label="All campaigns">
      <ResultBar {...bar} text={text} numberSpace="min-w-28" />

      {error && <PageError error={error} onRetry={retry} />}
      {!found && isLoading && <CardsLoading />}
      {found?.total === 0 && (
        <EmptyState
          icon={SearchX}
          title="No campaigns found"
          action={bar.canClear && (
            <Button variant="outline" onClick={bar.onClear}>Clear all filters</Button>
          )}
        >
          {bar.canClear
            ? 'No campaigns match your current filters.'
            : 'There are no campaigns right now. Check back soon.'}
        </EmptyState>
      )}
      {found?.total > 0 && (
        <>
          <div className="campaigns-grid dims-while-busy" aria-busy={isLoading}>
            {found.campaigns.map((campaign) => (
              <CampaignCard key={campaign._id} campaign={campaign} />
            ))}
          </div>
          {found.totalPages > 1 && (
            <nav className="mt-8 border-t border-border pt-4" aria-label="Campaign pages">
              <Pager
                page={found.page}
                totalPages={found.totalPages}
                total={found.total}
                noun="campaign"
                onChange={onPageChange}
              />
            </nav>
          )}
        </>
      )}
    </section>
  );
}

/** `count` cards that are still loading, in the place of the real ones. */
function CardsLoading({ count = 6, className = 'campaigns-grid' }) {
  return (
    <div className={`${className} appears-late`} aria-busy="true">
      {Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />)}
    </div>
  );
}

export { AllCampaigns, CardsLoading };
