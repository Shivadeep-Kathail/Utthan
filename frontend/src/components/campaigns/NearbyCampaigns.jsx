import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { List, Map as MapIcon } from 'lucide-react';
import { getNearbyCampaigns } from '@/api/campaigns.api';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { NoCampaigns } from '@/components/campaigns/NoCampaigns';
import { ChosenPlace, PlacePicker, RadiusSelect } from '@/components/campaigns/PlacePicker';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { PageError } from '@/components/feedback/PageError';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { readOption } from '@/hooks/useUrlFilters';
import { DEFAULT_RADIUS, LARGEST_RADIUS, RADIUS_OPTIONS } from '@/utils/radius';

const VIEWS = [
  { value: 'list', label: 'List', icon: List },
  { value: 'map', label: 'Map', icon: MapIcon },
];

/** Without the map, the list still works. */
function MapUnavailable() {
  return (
    <div className="nearby-map nearby-map--message" role="alert">
      The map could not be loaded. Use the list, or reload the page to try again.
    </div>
  );
}

// The map is large, so it is only downloaded when somebody opens it
const NearbyMap = lazy(() =>
  import('@/components/campaigns/NearbyMap').then(
    (module) => ({ default: module.NearbyMap }),
    () => ({ default: MapUnavailable }),
  ),
);

/**
 * Active campaigns around a place, as a list or on a map.
 *
 * `location` comes from usePlace. The radius and the view are kept in the
 * page's address (`params`), the place itself never is.
 */
function NearbyCampaigns({
  location, type, category, tag, params, onChange, onClearFilters,
}) {
  const { place, status, locate, choose } = location;
  if (!place) return <PlacePicker status={status} onLocate={locate} onChoose={choose} />;

  const radius = readOption(params, 'radius', RADIUS_OPTIONS) || DEFAULT_RADIUS;
  const view = params.get('view') === 'map' ? 'map' : 'list';

  return (
    <>
      <div className="nearby-bar">
        <ChosenPlace place={place} onChange={() => choose(null)} />

        <div className="nearby-options">
          <RadiusSelect value={radius} onChange={(value) => onChange({ radius: value })} />

          <div className="flex gap-1" role="group" aria-label="View">
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <Button
                key={value}
                variant={view === value ? 'secondary' : 'ghost'}
                aria-pressed={view === value}
                onClick={() => onChange({ view: value })}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <Results
        place={place}
        radius={radius}
        view={view}
        type={type}
        category={category}
        tag={tag}
        onWiden={() => onChange({ radius: LARGEST_RADIUS })}
        onClearFilters={onClearFilters}
      />
    </>
  );
}

function Results({ place, radius, view, type, category, tag, onWiden, onClearFilters }) {
  const [found, setFound] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const retry = useCallback(() => setRefreshKey((key) => key + 1), []);

  // A response to an older search is ignored, as in AllCampaigns
  const { lng, lat } = place;
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);

    getNearbyCampaigns({
      lng,
      lat,
      radius,
      ...(type && { type }),
      ...(category && { category }),
      ...(tag && { tags: tag }),
    })
      .then(({ data, total }) => {
        if (ignore) return;
        // With the radius they belong to, which the map draws
        setFound({ campaigns: data.campaigns, total, radius });
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        setError(err);
        setLoading(false);
      });

    return () => { ignore = true; };
  }, [lng, lat, radius, type, category, tag, refreshKey]);

  if (error) return <PageError error={error} onRetry={retry} />;

  // The map stays while something else is searched. The list is replaced.
  const isWaiting = loading && (view === 'list' || !found?.campaigns.length);
  if (isWaiting) {
    return view === 'map' ? (
      <Skeleton className="nearby-map" aria-busy="true" />
    ) : (
      <div className="campaigns-grid" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}
      </div>
    );
  }

  const { campaigns, total } = found;
  if (total === 0) {
    const hasFilters = Boolean(type || category || tag);
    return (
      <NoCampaigns
        text={`There are no active campaigns within ${radius} km${hasFilters ? ' that match your filters' : ''}.`}
      >
        {radius !== LARGEST_RADIUS && (
          <Button variant="outline" onClick={onWiden}>
            Search within {LARGEST_RADIUS} km
          </Button>
        )}
        {hasFilters && (
          <Button variant="outline" onClick={onClearFilters}>
            Clear all filters
          </Button>
        )}
      </NoCampaigns>
    );
  }

  return (
    <div aria-busy={loading}>
      <p className="nearby-summary" role="status">
        {total} active {total === 1 ? 'campaign' : 'campaigns'} within {found.radius} km
        {total > campaigns.length && `, showing the nearest ${campaigns.length}`}
      </p>
      {view === 'map' ? (
        <Suspense fallback={<Skeleton className="nearby-map" />}>
          <NearbyMap place={place} radius={Number(found.radius)} campaigns={campaigns} />
        </Suspense>
      ) : (
        <div className="campaigns-grid">
          {campaigns.map((campaign) => (
            <CampaignCard key={campaign._id} campaign={campaign} />
          ))}
        </div>
      )}
    </div>
  );
}

export { NearbyCampaigns };
