import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { CampaignCard } from '@/components/campaigns/CampaignCard';
import { RadiusSelect } from '@/components/campaigns/PlacePicker';
import { PageError } from '@/components/feedback/PageError';
import { CardGrid, CardsLoading } from '@/components/give/CardGrid';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getAmountRemaining } from '@/utils/donations';
import { formatChoice, formatCurrency, formatList } from '@/utils/format';
import { describeRows, toDonateLink, toGiveLink } from '@/utils/give';
import { countMatches, isEmpty, isNeeded, isQuantity, MAX_ITEMS } from '@/utils/offers';
import { LARGEST_RADIUS } from '@/utils/radius';
import { describeItem, withItem } from '@/utils/units';

const MAX_SHOWN_NEEDS = 12;
// Of the fundraisers and events. The server sends no more than this
const MAX_OTHERS = 6;
// With fewer campaigns than this, it offers to look further away
const FEW = 3;
// In the heading. More is "what you have"
const MAX_NAMED = 2;

const TITLE_ID = 'give-results-title';
const GROUP_TITLE = 'mb-3 text-lg font-semibold';
const NOTE = 'text-sm text-muted-foreground';

const NEEDS_TITLE = 'What campaigns near you need';

/** 10 blankets, 5 kg of rice. Without a clear quantity, "your rice" */
const describeGoods = ({ words, quantity, unit }) =>
  (unit && isQuantity(quantity) ? withItem(Number(quantity), unit, words) : `your ${words}`);

/** ₹500, 10 blankets and your time, for "Who can use …" */
function describeOffer({ items, money, time }) {
  const things = [
    ...items.map(describeGoods),
    money && (money.amount ? formatCurrency(money.amount) : 'your money'),
    time && 'your time',
  ].filter(Boolean);
  return things.length > MAX_NAMED ? 'what you have' : formatList(things);
}

/** Can one of these campaigns also use this? Then it isn't listed again for it. */
const canAlsoUse = (campaigns, need) =>
  campaigns.some(({ alsoTakes }) => alsoTakes?.includes(need));

/**
 * The campaigns that can use what somebody has, the nearest first, under one
 * heading with the distance to search. Goods, money and time are groups with
 * headings of their own only when several were offered.
 *
 * Below the groups, one line names what nobody needs. What campaigns nearby
 * need comes last, when none of them can use the goods, or there are none.
 * Without an offer it is all there is.
 *
 * - matches:   from useMatches. While newer ones are loading, it doesn't say
 *              yet that there are none
 * - needs:     what campaigns within `radius` need, see listNeedsNear
 * - answer:    what was read last. It is another one after every question
 * - onRadius:  gets the new distance
 * - onAdd:     gets what was chosen of `needs`
 */
function OfferMatches({
  offer, matches, needs, answer, error, isLoading, radius, onRadius, onRetry, onAdd,
}) {
  const title = useRef(null);
  // The last look further away: { answer, count }, with what was there before
  const [look, setLook] = useState(null);
  const isOffered = !isEmpty(offer);
  const kinds = [offer.items.length > 0, offer.money, offer.time].filter(Boolean);
  const isOnly = kinds.length === 1;
  const count = matches ? countMatches(matches) : 0;
  const isNothingYet = isLoading && count === 0;
  const unneeded = matches ? listUnneeded(offer, matches, needs) : [];

  const widen = () => {
    setLook({ answer, count });
    onRadius(LARGEST_RADIUS);
    // The pressed button goes
    title.current.focus({ preventScroll: true });
  };
  const hasLooked = radius === LARGEST_RADIUS && look?.answer === answer;

  return (
    <>
      {(isOffered || needs.length > 0) && (
        <div className="flex items-start justify-between gap-x-3">
          <h2
            ref={title}
            id={TITLE_ID}
            tabIndex={-1}
            className="min-w-0 rounded-sm py-1.75 text-xl font-semibold [overflow-wrap:anywhere]"
          >
            {isOffered ? `Who can use ${describeOffer(offer)}` : NEEDS_TITLE}
          </h2>
          <RadiusSelect
            value={radius}
            onChange={onRadius}
            variant="quiet"
            className="-mr-2 shrink-0"
          />
        </div>
      )}

      {error && <PageError error={error} onRetry={onRetry} />}
      {!matches && !error && isLoading && <CardsLoading />}
      {matches && (
        <div
          className={cn('dims-while-busy flex flex-col gap-10', !isOnly && count > 0 && 'mt-4')}
          aria-busy={isLoading}
        >
          <Groups offer={offer} matches={matches} isOnly={isOnly} radius={radius} />
          {isOffered && (
            <div
              className={cn(
                'flex flex-col items-start gap-4 empty:hidden',
                count === 0 ? '-mt-1' : isOnly && '-mt-4',
              )}
            >
              {(unneeded.length > 0 || isNothingYet) && (
                <Status>
                  {isLoading
                    ? 'Looking for campaigns…'
                    : `Nobody within ${radius} km needs ${formatChoice(unneeded)} right now.`}
                </Status>
              )}
              {isNothingYet && <CardsLoading className="w-full" />}
              {count < FEW && radius !== LARGEST_RADIUS && !isNothingYet && (
                <Button type="button" variant="outline" onClick={widen}>
                  Look within {LARGEST_RADIUS} km
                </Button>
              )}
              {hasLooked && (
                <Status className={cn(unneeded.length > 0 && '-mt-3')}>
                  {!isLoading && count <= look.count && `That's everything within ${radius} km.`}
                </Status>
              )}
            </div>
          )}

          {needs.length > 0 && matches.total === 0 && !(offer.items.length > 0 && isLoading) && (
            <Needs
              needs={needs}
              hasTitle={isOffered}
              canAdd={offer.items.length < MAX_ITEMS}
              onAdd={onAdd}
            />
          )}
        </div>
      )}
    </>
  );
}

/** A muted line that screen readers are told about when it changes. */
const Status = ({ className, children }) => (
  <p role="status" className={children ? cn(NOTE, className) : 'sr-only'}>{children}</p>
);

/** What the fundraisers and events are for, of what somebody offers. */
const isMoneyUsed = ({ goods, fundraisers }) =>
  fundraisers.length > 0 || canAlsoUse(goods.map(({ campaign }) => campaign), 'money');
const isTimeUsed = ({ goods, fundraisers, events }) =>
  events.length > 0
  || canAlsoUse([...goods.map(({ campaign }) => campaign), ...fundraisers], 'people');

/** Goods, money and time. Those with campaigns of their own come first. */
function Groups({ offer, matches, ...shared }) {
  const { goods, fundraisers, events } = matches;
  return [
    goods.length > 0 && {
      size: goods.length,
      content: <Goods key="goods" matches={matches} {...shared} />,
    },
    offer.money && isMoneyUsed(matches) && {
      size: fundraisers.length,
      content: (
        <Others
          key="money"
          title="Fundraisers near you"
          campaigns={fundraisers}
          type="fundraising"
          renderAction={(campaign) => <Give campaign={campaign} amount={offer.money.amount} />}
          {...shared}
        />
      ),
    },
    offer.time && isTimeUsed(matches) && {
      size: events.length,
      content: (
        <Others
          key="time"
          title="Places to help near you"
          campaigns={events}
          type="participation"
          {...shared}
        />
      ),
    },
  ]
    .filter(Boolean)
    // Sorting keeps the order of equal ones
    .sort((a, b) => (b.size > 0) - (a.size > 0))
    .map(({ content }) => content);
}

/** brake pads, socks and money, when nobody within the distance needs them. */
const listUnneeded = (offer, matches, needs) => [
  ...new Set(offer.items.filter((item) => !isNeeded(item, needs)).map(({ words }) => words.toLowerCase())),
  ...(offer.money && !isMoneyUsed(matches) ? ['money'] : []),
  ...(offer.time && !isTimeUsed(matches) ? ['volunteers'] : []),
];

/** The campaigns for one kind of gift. The only one needs no heading. */
function Group({ title, isOnly, children }) {
  const id = useId();
  return (
    <section aria-labelledby={isOnly ? TITLE_ID : id}>
      {!isOnly && <h2 id={id} className={GROUP_TITLE}>{title}</h2>}
      {children}
    </section>
  );
}

function Goods({ matches: { goods, total }, isOnly, radius }) {
  return (
    <Group title="Who needs your goods" isOnly={isOnly}>
      <p className={cn(NOTE, isOnly ? '-mt-1' : '-mt-2.5')} role="status">
        {total} {total === 1 ? 'campaign' : 'campaigns'} within {radius} km{' '}
        {total === 1 ? 'needs' : 'need'} what you have
        {total > goods.length && `, showing the nearest ${goods.length}`}.
      </p>
      <CardGrid className="mt-4">
        {goods.map(({ campaign, items }) => (
          <CampaignCard key={campaign._id} campaign={campaign}>
            <Pledge campaign={campaign} items={items} />
          </CampaignCard>
        ))}
      </CardGrid>
    </Group>
  );
}

const YOURS = { money: 'money', people: 'time' };

/**
 * What else of the offer a community drive can use. The card itself says what
 * the campaign "also needs", offered or not.
 */
const describeAlso = ({ alsoTakes }) =>
  `Can also use your ${formatList(alsoTakes.map((need) => YOURS[need]))}`;

/** The end of a card: a link to where this is given, and `children` above it. */
function CardAction({ to, label, children }) {
  return (
    // Above the link that covers the whole card
    <div className="mt-auto flex flex-col gap-3 pt-1">
      {children}
      <Link to={to} className={buttonVariants({ className: 'relative z-1 w-full' })}>
        <span className="truncate">{label}</span>
      </Link>
    </div>
  );
}

/** What this campaign needs of the goods, and a link to its pledge form. */
function Pledge({ campaign, items }) {
  const rows = items.map(({ name, ...item }) => ({ item: name, ...item }));
  return (
    <CardAction to={toGiveLink(campaign.slug, items)} label={`Pledge ${describeRows(rows)}`}>
      <ul className="text-sm [overflow-wrap:anywhere]">
        {items.map(({ name, available, unit }) => (
          <li key={name}>Needs {describeItem({ item: name, quantity: available, unit })}</li>
        ))}
        {campaign.alsoTakes && <li>{describeAlso(campaign)}</li>}
      </ul>
    </CardAction>
  );
}

/** A link to the money panel. As with goods, never with more than is needed. */
function Give({ campaign, amount }) {
  const possible = amount && Math.min(amount, getAmountRemaining(campaign));
  return (
    <CardAction
      to={toDonateLink(campaign.slug, possible)}
      label={possible ? `Give ${formatCurrency(possible)}` : 'Give money'}
    >
      {campaign.alsoTakes && <p className="text-sm">{describeAlso(campaign)}</p>}
    </CardAction>
  );
}

/** What else campaigns nearby need. Each is a button that adds it. */
function Needs({ needs, hasTitle, canAdd, onAdd }) {
  const id = useId();
  return (
    <section aria-labelledby={hasTitle ? id : TITLE_ID}>
      {hasTitle && <h2 id={id} className={GROUP_TITLE}>{NEEDS_TITLE}</h2>}
      <p className={cn(NOTE, 'mb-4', hasTitle ? '-mt-2.5' : '-mt-1')}>
        Do you have any of this? Add it to see who needs it.
      </p>
      <div className="flex flex-wrap gap-2">
        {needs.slice(0, MAX_SHOWN_NEEDS).map((one) => (
          <Button
            key={one.name}
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-11 max-w-full shrink py-1 text-left wrap-anywhere whitespace-normal md:h-auto md:min-h-9"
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
 * A drive that is among the campaigns above can use it too, and is not repeated
 * here. `renderAction` is what their cards end with.
 */
function Others({ title, campaigns, type, renderAction, isOnly, radius }) {
  return (
    <Group title={title} isOnly={isOnly}>
      {campaigns.length === 0 ? (
        <p className={cn(NOTE, '-mt-2.5')}>You can already help with this in a campaign above.</p>
      ) : (
        <>
          <CardGrid className={cn(isOnly && 'mt-2')}>
            {campaigns.map((campaign) => (
              <CampaignCard key={campaign._id} campaign={campaign}>
                {renderAction?.(campaign) ?? (campaign.alsoTakes && (
                  <p className="mt-auto text-sm">{describeAlso(campaign)}</p>
                ))}
              </CampaignCard>
            ))}
          </CardGrid>
          {campaigns.length === MAX_OTHERS && (
            <Link
              // The place is remembered, see usePlace
              to={`/campaigns?${new URLSearchParams({ near: '1', type, radius })}`}
              className="mt-6 inline-block font-semibold underline underline-offset-4 hover:decoration-2"
            >
              See all of them
            </Link>
          )}
        </>
      )}
    </Group>
  );
}

export { OfferMatches };
