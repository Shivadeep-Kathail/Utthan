import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as campaignsApi from '@/api/campaigns.api';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { NoCampaigns } from '@/components/campaigns/NoCampaigns';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { PageError } from '@/components/feedback/PageError';
import { Button } from '@/components/ui/button';

/** Items per page for the campaigns grid. */
const PAGE_LIMIT = 12;

/** Every public campaign that matches the filters, page by page. */
function AllCampaigns({ type, category, tag, sort, page, onPageChange, onClearFilters }) {
  const [campaigns, setCampaigns] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const retry = useCallback(() => setRefreshKey((key) => key + 1), []);

  // When the filters change before a response arrives, that response is
  // ignored so it can't overwrite newer campaigns.
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);

    campaignsApi
      .getCampaigns({
        page,
        limit: PAGE_LIMIT,
        sort,
        ...(type && { type }),
        ...(category && { category }),
        ...(tag && { tags: tag }),
      })
      .then(({ data, totalPages }) => {
        if (ignore) return;
        if (page > 1 && page > totalPages) {
          // There are fewer pages now, or the number was typed
          onPageChange(totalPages);
          return;
        }
        setCampaigns(data.campaigns);
        setHasMore(page < totalPages);
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        setError(err);
        setLoading(false);
      });

    return () => { ignore = true; };
  }, [type, category, tag, sort, page, refreshKey, onPageChange]);

  /** The buttons are below the list. The next page starts at the top. */
  const turnTo = (next) => {
    window.scrollTo(0, 0);
    onPageChange(next);
  };

  if (error) return <PageError error={error} onRetry={retry} />;

  if (loading) {
    return (
      <div className="campaigns-grid" aria-busy="true">
        {Array.from({ length: PAGE_LIMIT }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (campaigns.length === 0) {
    const hasFilters = Boolean(type || category || tag);
    return (
      <NoCampaigns
        text={
          hasFilters
            ? 'No campaigns match your current filters. Try adjusting your criteria or clear all filters.'
            : 'There are no campaigns available right now. Check back soon!'
        }
      >
        {hasFilters && (
          <Button variant="outline" onClick={onClearFilters}>
            Clear all filters
          </Button>
        )}
      </NoCampaigns>
    );
  }

  return (
    <>
      <div className="campaigns-grid">
        {campaigns.map((campaign) => (
          <CampaignCard key={campaign._id} campaign={campaign} />
        ))}
      </div>

      <nav className="campaigns-pagination" aria-label="Campaign pages">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => turnTo(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Previous
        </Button>

        <span className="campaigns-pagination-info">Page {page}</span>

        <Button
          variant="outline"
          size="sm"
          disabled={!hasMore}
          onClick={() => turnTo(page + 1)}
        >
          Next
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </nav>
    </>
  );
}

export { AllCampaigns };
