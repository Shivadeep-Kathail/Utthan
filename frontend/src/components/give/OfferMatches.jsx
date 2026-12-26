import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { Button, buttonVariants } from '@/components/ui/button';
import { formatList } from '@/utils/format';
import { describeRows, toGiveLink } from '@/utils/give';
import { MAX_ITEMS } from '@/utils/offers';
import { LARGEST_RADIUS } from '@/utils/radius';
import { describeItem } from '@/utils/units';

const MAX_SHOWN_NEEDS = 12;
// Of the fundraisers and events. The server sends no more than this
const MAX_OTHERS = 6;

/**
 * The campaigns that need what somebody has, the nearest first. While newer
 * ones are loading, it doesn't say yet that there are none.
 */
function OfferMatches({ offer, matches, isLoading, radius, onWiden, onAdd }) {
  const hasGoods = offer.items.length > 0;
  const { goods, total, fundraisers, events, wanted } = matches;

  return (
    <>
      {hasGoods && (
        <Goods matches={matches} isLoading={isLoading} radius={radius} onWiden={onWiden} />
      )}
      {(!hasGoods || (total === 0 && !isLoading)) && (
        <Needs
          wanted={wanted.filter(({ distance }) => distance <= Number(radius))}
          canAdd={offer.items.length < MAX_ITEMS}
          onAdd={onAdd}
        />
      )}
      {offer.money && (
        <Others
          title="Fundraisers near you"
          campaigns={fundraisers}
          type="fundraising"
          none="There are no open fundraisers"
          isListedAbove={isListed(goods, 'money')}
          isLoading={isLoading}
          radius={radius}
          onWiden={onWiden}
        />
      )}
      {offer.time && (
        <Others
          title="Places to help near you"
          campaigns={events}
          type="participation"
          none="Nobody is looking for more people"
          isListedAbove={
            isListed(goods, 'people') ||
            fundraisers.some(({ alsoTakes }) => alsoTakes?.includes('people'))
          }
          isLoading={isLoading}
          radius={radius}
          onWiden={onWiden}
        />
      )}
    </>
  );
}

/** Is a community drive that can also use this already among the goods? */
const isListed = (goods, need) =>
  goods.some(({ campaign }) => campaign.alsoTakes?.includes(need));

function CardsLoading() {
  return (
    <div className="campaigns-grid" aria-busy="true">
      {Array.from({ length: 3 }, (_, i) => <CardSkeleton key={i} />)}
    </div>
  );
}

function Goods({ matches, isLoading, radius, onWiden }) {
  const { goods, total, totalEverywhere } = matches;
  const isWaiting = isLoading && total === 0;
  let summary = `No campaign within ${radius} km needs this right now.`;
  if (total > 0) {
    summary = `${total} ${total === 1 ? 'campaign' : 'campaigns'} within ${radius} km ${
      total === 1 ? 'needs' : 'need'} what you have${
      total > goods.length ? `, showing the nearest ${goods.length}` : ''}.`;
  }

  return (
    <section aria-labelledby="give-goods-title">
      <h2 id="give-goods-title" className="give-title">Who needs it</h2>
      <p className="nearby-summary" role="status">{isWaiting ? 'Looking for campaigns…' : summary}</p>
      {isWaiting && <CardsLoading />}
      {total > 0 && (
        <div className="campaigns-grid">
          {goods.map(({ campaign, items }) => (
            <CampaignCard key={campaign._id} campaign={campaign}>
              <Pledge campaign={campaign} items={items} />
            </CampaignCard>
          ))}
        </div>
      )}
      {!isLoading && totalEverywhere > total && (
        <Button type="button" variant="outline" className="mt-4" onClick={onWiden}>
          Show {totalEverywhere} within {LARGEST_RADIUS} km
        </Button>
      )}
    </section>
  );
}

const YOURS = { money: 'money', people: 'time' };

/**
 * What else of the offer a community drive can use. The card itself says what
 * the campaign "also needs", offered or not.
 */
const describeAlso = ({ alsoTakes }) =>
  `Can also use your ${formatList(alsoTakes.map((need) => YOURS[need]))}`;

/** What this campaign needs of it, and a link to its pledge form. */
function Pledge({ campaign, items }) {
  const label = describeRows(items.map(({ name, ...item }) => ({ item: name, ...item })));

  return (
    <div className="give-pledge">
      <ul className="give-pledge-needs">
        {items.map(({ name, available, unit }) => (
          <li key={name}>Needs {describeItem({ item: name, quantity: available, unit })}</li>
        ))}
        {campaign.alsoTakes && <li>{describeAlso(campaign)}</li>}
      </ul>
      <Link
        to={toGiveLink(campaign.slug, items)}
        className={buttonVariants({ className: 'give-pledge-link' })}
      >
        <span className="truncate">Pledge {label}</span>
      </Link>
    </div>
  );
}

/** What else campaigns nearby need. Each is a button that adds it. */
function Needs({ wanted, canAdd, onAdd }) {
  if (wanted.length === 0) {
    return (
      <p className="nearby-summary">
        No campaign in this area is collecting goods at the moment.
      </p>
    );
  }
  return (
    <section aria-labelledby="give-needs-title">
      <h2 id="give-needs-title" className="give-title">What campaigns near you need</h2>
      <div className="give-examples">
        {wanted.slice(0, MAX_SHOWN_NEEDS).map((one) => (
          <Button
            key={one.name}
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-7 max-w-full shrink text-left wrap-anywhere whitespace-normal"
            disabled={!canAdd}
            onClick={() => onAdd(one)}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {one.name}
          </Button>
        ))}
      </div>
    </section>
  );
}

/**
 * A few campaigns that need money or people, and a link to all of them nearby.
 * A drive that `isListedAbove` is not repeated here.
 */
function Others({
  title, campaigns, type, none, isListedAbove, isLoading, radius, onWiden,
}) {
  const id = `give-${type}-title`;
  if (isLoading && campaigns.length === 0) return <CardsLoading />;

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="give-title">{title}</h2>
      {campaigns.length === 0 ? (
        <>
          <p className="nearby-summary" role="status">
            {isListedAbove
              ? 'You can already help with this in a campaign above.'
              : `${none} within ${radius} km.`}
          </p>
          {radius !== LARGEST_RADIUS && (
            <Button type="button" variant="outline" onClick={onWiden}>
              Search within {LARGEST_RADIUS} km
            </Button>
          )}
        </>
      ) : (
        <>
          <div className="campaigns-grid">
            {campaigns.map((campaign) => (
              <CampaignCard key={campaign._id} campaign={campaign}>
                {campaign.alsoTakes && (
                  <p className="give-pledge-needs">{describeAlso(campaign)}</p>
                )}
              </CampaignCard>
            ))}
          </div>
          {campaigns.length === MAX_OTHERS && (
            <Link
              // The place is remembered, see usePlace
              to={`/campaigns?${new URLSearchParams({ near: '1', type, radius })}`}
              className="mt-4 inline-block font-semibold underline underline-offset-4 hover:decoration-2"
            >
              See all of them
            </Link>
          )}
        </>
      )}
    </section>
  );
}

export { CardsLoading, OfferMatches };
