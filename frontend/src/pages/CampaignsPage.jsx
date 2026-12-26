import { useCallback, useEffect, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { getTags } from '@/api/campaigns.api';
import { AllCampaigns } from '@/components/campaigns/AllCampaigns';
import { FilterDrawer, FilterRow } from '@/components/campaigns/CampaignFilters';
import { NearbyCampaigns } from '@/components/campaigns/NearbyCampaigns';
import { Button } from '@/components/ui/button';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { usePlace } from '@/hooks/usePlace';
import { readOption, readPage, useUrlFilters } from '@/hooks/useUrlFilters';
import {
  CATEGORY_OPTIONS, DEFAULT_SORT, SORT_OPTIONS, TYPE_OPTIONS,
} from '@/utils/filters';
import { readTag } from '@/utils/tags';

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

const labelOf = (options, value) => options.find((option) => option.value === value)?.label;

/**
 * Finding a campaign: type, category and tag above either all campaigns
 * (sorted, page by page) or the ones near a place (?near=1).
 *
 * The filters are kept in the page's address, so a link such as
 * /campaigns?type=fundraising can choose them.
 */
function CampaignsPage() {
  const [params, updateParams] = useUrlFilters();
  const location = usePlace();
  const isWide = useMediaQuery(WIDE);
  const [total, setTotal] = useState(null);

  const filters = {
    type: readOption(params, 'type', TYPE_OPTIONS),
    category: readOption(params, 'category', CATEGORY_OPTIONS),
    tag: readTag(params),
  };
  const tagOptions = useTagOptions(filters.tag);
  const sort = readOption(params, 'sort', SORT_OPTIONS) || DEFAULT_SORT;
  const isNearby = params.get('near') === '1';

  const openPage = useCallback(
    (next) => updateParams({ page: next > 1 ? String(next) : '' }),
    [updateParams],
  );

  // The order goes back to normal too, but not the place
  const clearFilters = () => updateParams({ type: '', category: '', tag: '', sort: '' });

  const toggleNearby = (event) => {
    // A double click would switch it on and off again
    if (event.detail > 1) return;
    setTotal(null);
    if (isNearby) {
      updateParams({ near: '', radius: '', view: '' });
    } else {
      updateParams({ near: '1' });
      location.locate();
    }
  };

  const bar = {
    canClear: Boolean(filters.type || filters.category || filters.tag),
    // Next to the buttons for the type, a chip for it would say the same again
    chips: [
      { name: 'type', label: !isWide && labelOf(TYPE_OPTIONS, filters.type) },
      { name: 'category', label: filters.category && labelOf(CATEGORY_OPTIONS, filters.category) },
      { name: 'tag', label: filters.tag && `#${filters.tag}` },
    ].filter(({ label }) => label),
    onRemove: (name) => updateParams({ [name]: '' }),
    onClear: clearFilters,
  };
  const choices = {
    filters, tagOptions, categoryOptions: CATEGORY_OPTIONS, onChange: updateParams,
  };
  // Nearby campaigns always start with the nearest
  const nearbyButton = (
    <Button variant="outline" onClick={toggleNearby}>
      {!isNearby && <LocateFixed aria-hidden="true" />}
      {isNearby ? 'Show all campaigns' : 'Near me'}
    </Button>
  );

  return (
    <div className="pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-3xl font-semibold md:text-4xl">Campaigns</h1>
          <p className="mt-1 text-muted-foreground">
            Find a cause near you or anywhere in India.
          </p>
        </div>
        {isWide && nearbyButton}
      </div>

      <div className="mt-6">
        {isWide ? (
          <FilterRow {...choices} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <FilterDrawer {...choices} sort={isNearby ? null : sort} total={total} />
            {nearbyButton}
          </div>
        )}
      </div>

      {isNearby ? (
        <NearbyCampaigns
          location={location}
          filters={filters}
          bar={bar}
          params={params}
          isWide={isWide}
          onChange={updateParams}
          onTotal={setTotal}
        />
      ) : (
        <AllCampaigns
          filters={filters}
          bar={bar}
          sort={sort}
          onSortChange={isWide ? updateParams : undefined}
          page={readPage(params)}
          onPageChange={openPage}
          onTotal={setTotal}
        />
      )}
    </div>
  );
}

export default CampaignsPage;
