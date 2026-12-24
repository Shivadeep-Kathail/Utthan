import { useCallback, useEffect, useState } from 'react';
import { LocateFixed, SlidersHorizontal } from 'lucide-react';
import { getTags } from '@/api/campaigns.api';
import { AllCampaigns } from '@/components/campaigns/AllCampaigns';
import { NearbyCampaigns } from '@/components/campaigns/NearbyCampaigns';
import { usePlace } from '@/hooks/usePlace';
import { readOption, readPage, useUrlFilters } from '@/hooks/useUrlFilters';
import { readTag } from '@/utils/tags';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';

/**
 * Backend type enum values → display labels. The first three also find the
 * community drives that ask for the same.
 */
const TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  { value: 'fundraising', label: 'Fundraising' },
  { value: 'participation', label: 'Participation' },
  { value: 'goods-donation', label: 'Goods Donation' },
  { value: 'community-drive', label: 'Community Drive' },
];

/** Backend category enum values → display labels. */
const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'medical', label: 'Medical' },
  { value: 'education', label: 'Education' },
  { value: 'social', label: 'Social' },
  { value: 'animal-welfare', label: 'Animal Welfare' },
  { value: 'disaster-relief', label: 'Disaster Relief' },
  { value: 'women-empowerment', label: 'Women Empowerment' },
  { value: 'child-welfare', label: 'Child Welfare' },
  { value: 'environment', label: 'Environment' },
  { value: 'community-development', label: 'Community Development' },
  { value: 'other', label: 'Other' },
];

/** Sort options. Values match backend ApiFeatures sort format. */
const SORT_OPTIONS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'title', label: 'A → Z' },
  { value: '-title', label: 'Z → A' },
];
const DEFAULT_SORT = '-createdAt';

/**
 * The options of the tag filter: the most used tags, and the chosen one when
 * it is not among them. Without an answer from the server, only that one.
 */
function useTagOptions(chosen) {
  const [tags, setTags] = useState([]);

  useEffect(() => {
    let ignore = false;
    getTags()
      .then(({ data }) => { if (!ignore) setTags(data.tags.map(({ tag }) => tag)); })
      .catch(() => {});
    return () => { ignore = true; };
  }, []);

  const all = chosen && !tags.includes(chosen) ? [chosen, ...tags] : tags;
  return [
    { value: '', label: 'All tags' },
    ...all.map((tag) => ({ value: tag, label: `#${tag}` })),
  ];
}

/**
 * Campaign discovery page — type, category and tag filters above either all
 * campaigns (sorted, page by page) or the ones near a place (?near=1).
 *
 * Filter state is synced with URL search params so links from
 * CampaignTypes (e.g. /campaigns?type=fundraising) work on arrival.
 */
function CampaignsPage() {
  const [params, updateParams] = useUrlFilters();
  const location = usePlace();

  // Derive filter state from URL search params
  const type = readOption(params, 'type', TYPE_OPTIONS);
  const category = readOption(params, 'category', CATEGORY_OPTIONS);
  const tag = readTag(params);
  const tagOptions = useTagOptions(tag);
  const sort = readOption(params, 'sort', SORT_OPTIONS) || DEFAULT_SORT;
  const page = readPage(params);

  const isNearby = params.get('near') === '1';

  const openPage = useCallback(
    (next) => updateParams({ page: next > 1 ? String(next) : '' }),
    [updateParams],
  );

  const hasActiveFilters = type || category || tag;

  // The order of the campaigns goes back to normal too, but not the place
  const clearFilters = () => updateParams({ type: '', category: '', tag: '', sort: '' });

  const toggleNearby = (event) => {
    // A double click would switch it on and off again
    if (event.detail > 1) return;
    if (isNearby) {
      updateParams({ near: '', radius: '', view: '' });
    } else {
      updateParams({ near: '1' });
      location.locate();
    }
  };

  // ── UI ───────────────────────────────────────────────────────

  return (
    <section className="campaigns-page" aria-labelledby="campaigns-heading">
      {/* Header */}
      <div className="campaigns-page-header">
        <div>
          <h1 id="campaigns-heading" className="campaigns-page-title">
            Discover Campaigns
          </h1>
          <p className="campaigns-page-subtitle">
            Find and support causes that matter to you.
          </p>
        </div>
      </div>

      {/* Filters bar */}
      <div className="campaigns-controls">
        <div className="campaigns-filters">
          <SlidersHorizontal
            className="campaigns-filters-icon"
            aria-hidden="true"
          />

          {/* Type filter */}
          <Select items={TYPE_OPTIONS} value={type} onValueChange={(val) => updateParams({ type: val })}>
            <SelectTrigger className="campaigns-select-trigger" aria-label="Filter by type">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              {TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Category filter */}
          <Select
            items={CATEGORY_OPTIONS}
            value={category}
            onValueChange={(val) => updateParams({ category: val })}
          >
            <SelectTrigger className="campaigns-select-trigger" aria-label="Filter by category">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              {CATEGORY_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Tag filter. Disabled as long as no campaign has a tag */}
          <Select
            items={tagOptions}
            value={tag}
            onValueChange={(val) => updateParams({ tag: val })}
            disabled={tagOptions.length === 1}
          >
            <SelectTrigger className="campaigns-select-trigger" aria-label="Filter by tag">
              <SelectValue placeholder="All tags" className="block! truncate" />
            </SelectTrigger>
            {/* Tags can be longer than the field */}
            <SelectContent className="w-max max-w-(--available-width) min-w-(--anchor-width)">
              {tagOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Sort. Nearby campaigns always start with the nearest */}
          {!isNearby && (
            <Select items={SORT_OPTIONS} value={sort} onValueChange={(val) => updateParams({ sort: val })}>
              <SelectTrigger className="campaigns-select-trigger" aria-label="Sort campaigns">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button variant="outline" onClick={toggleNearby}>
            {!isNearby && <LocateFixed className="size-4" aria-hidden="true" />}
            {isNearby ? 'Show all campaigns' : 'Near me'}
          </Button>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            className="campaigns-clear-filters"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        )}
      </div>

      {isNearby ? (
        <NearbyCampaigns
          location={location}
          type={type}
          category={category}
          tag={tag}
          params={params}
          onChange={updateParams}
          onClearFilters={clearFilters}
        />
      ) : (
        <AllCampaigns
          type={type}
          category={category}
          tag={tag}
          sort={sort}
          page={page}
          onPageChange={openPage}
          onClearFilters={clearFilters}
        />
      )}
    </section>
  );
}

export default CampaignsPage;
