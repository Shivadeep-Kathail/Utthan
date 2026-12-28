import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { List, Map as MapIcon, SearchX } from 'lucide-react';
import { getNearbyCampaigns } from '@/api/campaigns.api';
import { CardsLoading } from '@/components/campaigns/AllCampaigns';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { ChosenPlace, PlacePicker, RadiusSelect } from '@/components/campaigns/PlacePicker';
import { MenuRow, ResultBar } from '@/components/campaigns/ResultBar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageError } from '@/components/feedback/PageError';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleItem } from '@/components/ui/toggle-group';
import { readOption } from '@/hooks/useUrlFilters';
import { cn } from '@/lib/utils';
import { DEFAULT_RADIUS, LARGEST_RADIUS, RADIUS_OPTIONS } from '@/utils/radius';

const VIEWS = [
  { value: 'list', label: 'List', icon: List },
  { value: 'map', label: 'Map', icon: MapIcon },
];

const MAP_LOOK = 'w-full overflow-hidden rounded-[14px] border border-border';

/** Without the map, the list still works. */
function MapUnavailable({ className }) {
  return (
    <p
      className={cn(MAP_LOOK, className, 'flex items-center justify-center bg-muted p-8 text-center text-muted-foreground')}
      role="alert"
    >
      The map could not be loaded. Use the list, or reload the page to try again.
    </p>
  );
}

// The map is large, so it is only downloaded when it is shown
const NearbyMap = lazy(() =>
  import('@/components/campaigns/NearbyMap').then(
    (module) => ({ default: module.NearbyMap }),
    () => ({ default: MapUnavailable }),
  ),
);

/**
 * Active campaigns around a place: a list with a map next to it, or on phones
 * one of the two.
 *
 * `location` comes from usePlace. The radius and the view are kept in the
 * page's address (`params`), the place itself never is.
 */
function NearbyCampaigns({
  location, filters, bar, params, isWide, onChange, onTotal,
}) {
  const { place, status, locate, choose } = location;
  if (!place) {
    return (
      <>
        {isWide && <div className="mt-6 flex justify-end"><MenuRow>{bar.children}</MenuRow></div>}
        <PlacePicker status={status} onLocate={locate} onChoose={choose} />
      </>
    );
  }

  const radius = readOption(params, 'radius', RADIUS_OPTIONS) || DEFAULT_RADIUS;
  const view = params.get('view') === 'map' ? 'map' : 'list';

  const chosenPlace = <ChosenPlace place={place} onChange={() => choose(null)} />;
  const radiusSelect = (look) => (
    <RadiusSelect value={radius} onChange={(value) => onChange({ radius: value })} {...look} />
  );

  return (
    <section aria-label="Campaigns near you">
      {!isWide && (
        <div className="mt-4 space-y-2">
          {chosenPlace}
          <div className="flex flex-wrap gap-2">
            {radiusSelect({ className: 'w-44 max-w-44 flex-1 basis-36' })}
            <ToggleGroup
              aria-label="View"
              value={view}
              // One of the two is always chosen
              onValueChange={(next) => next && onChange({ view: next })}
              className="shrink-0 flex-nowrap max-[20rem]:shrink max-[20rem]:flex-wrap"
            >
              {VIEWS.map(({ value, label, icon: Icon }) => (
                <ToggleItem key={value} value={value}>
                  <Icon aria-hidden="true" />
                  {label}
                </ToggleItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
      )}

      <Results
        place={place}
        radius={radius}
        filters={filters}
        bar={{
          ...bar,
          children: isWide && (
            <>
              {bar.children}
              {/* Like the words of a menu */}
              <div className="min-w-0 pl-2">{chosenPlace}</div>
              {radiusSelect({ variant: 'quiet', className: '' })}
            </>
          ),
        }}
        view={isWide ? 'both' : view}
        onWiden={() => onChange({ radius: LARGEST_RADIUS })}
        onTotal={onTotal}
      />
    </section>
  );
}

const NONE = [];

function Results({ place, radius, filters, bar, view, onWiden, onTotal }) {
  const { type, category, tag } = filters;
  const [found, setFound] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((number) => number + 1), []);
  // The ids of the campaigns whose card or marker is pointed at
  const [active, setActive] = useState(NONE);

  // A response to an older search is ignored, as in AllCampaigns
  const { lng, lat } = place;
  useEffect(() => {
    let ignore = false;
    setIsLoading(true);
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
  }, [lng, lat, radius, type, category, tag, attempt, onTotal]);

  const { campaigns, total } = found ?? {};
  let text = 'Looking for campaigns…';
  if (found) {
    text = `${total} active ${total === 1 ? 'campaign' : 'campaigns'} within ${found.radius} km${
      total > campaigns.length ? `, showing the nearest ${campaigns.length}` : ''}`;
  }
  if (error) text = 'No campaigns loaded';

  const isBoth = view === 'both';
  const mapHeight = isBoth ? 'h-[clamp(20rem,calc(100dvh-9rem),34rem)]' : 'h-[min(32rem,65vh)]';

  return (
    <>
      <ResultBar
        {...bar}
        text={text}
        numberSpace="min-w-68"
        // Narrower than this, the menus always have a row of their own. So the
        // campaigns don't move when a filter is chosen
        menusClassName="max-[75rem]:basis-full"
      />

      {error && <PageError error={error} onRetry={retry} />}
      {!found && isLoading && <CardsLoading count={isBoth ? 2 : 3} />}
      {total === 0 && (
        <EmptyState
          icon={SearchX}
          title="No campaigns found"
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              {found.radius !== LARGEST_RADIUS && (
                <Button variant="outline" onClick={onWiden}>
                  Search within {LARGEST_RADIUS} km
                </Button>
              )}
              {bar.canClear && (
                <Button variant="outline" onClick={bar.onClear}>Clear all filters</Button>
              )}
            </div>
          )}
        >
          There are no active campaigns within {found.radius} km
          {bar.canClear && ' that match your filters'}.
        </EmptyState>
      )}
      {total > 0 && (
        <div
          className={cn(isBoth && 'grid grid-cols-2 items-start gap-6')}
          aria-busy={isLoading}
        >
          {view !== 'map' && (
            <div className={cn('dims-while-busy', isBoth ? 'space-y-4' : 'campaigns-grid')}>
              {campaigns.map((campaign) => (
                <CampaignCard
                  key={campaign._id}
                  campaign={campaign}
                  isRow={isBoth}
                  isActive={isBoth && active.includes(campaign._id)}
                  onActivate={isBoth ? setActive : undefined}
                />
              ))}
            </div>
          )}
          {view !== 'list' && (
            <div className={cn(isBoth && 'sticky top-20')}>
              <Suspense fallback={<Skeleton className={cn(MAP_LOOK, mapHeight)} />}>
                <NearbyMap
                  place={place}
                  radius={Number(found.radius)}
                  campaigns={campaigns}
                  active={active}
                  onActivate={setActive}
                  className={cn(MAP_LOOK, mapHeight)}
                />
              </Suspense>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export { NearbyCampaigns };
