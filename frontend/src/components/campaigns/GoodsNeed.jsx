import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useGift } from '@/hooks/useGift';
import { useHeld } from '@/hooks/useHeld';
import { useLostFocus } from '@/hooks/useLostFocus';
import { usePledge } from '@/hooks/usePledge';
import {
  canStillGive, getAvailable, getProgress, isItemComplete, isNeedComplete, roundPercentage,
} from '@/utils/campaigns';
import { listItems } from '@/utils/donations';
import { describeRows, readGive, toGiveLink } from '@/utils/give';
import { getTrackName } from '@/utils/ownGifts';
import { describeTotal, getCommonUnit, withUnit } from '@/utils/units';
import { LiveNote } from '@/components/campaigns/LiveNote';
import { MyPledges } from '@/components/campaigns/MyPledges';
import { Complete, NeedRow, PANEL, PANEL_OPENS } from '@/components/campaigns/NeedRow';
import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { Thanks } from '@/components/campaigns/Thanks';
import { FieldError } from '@/components/feedback/FieldError';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { QuantityField } from '@/components/ui/quantity-field';

// A list this long starts with the first few items that something is needed of
const LONG_LIST = 10;
const SHOWN_FIRST = 6;

/** 2 blankets as "2 items", and 5 kg as "5 kg". */
const inUnit = (item) => (quantity) => describeTotal(quantity, [item]);

/** How much of one item the visitor gave: { given, promised }. */
const getMine = (pledges, name) => {
  const count = (status) =>
    pledges
      .filter((pledge) => pledge.status === status)
      .flatMap(({ items }) => items)
      .filter(({ item }) => item === name)
      .reduce((total, { quantity }) => total + quantity, 0);
  return { given: count('collected'), promised: count('pledged') };
};

/** How far all items are together, or how many are complete for mixed units. */
function describeGoods(campaign) {
  const items = campaign.items ?? [];
  const { done, goal, percentage } = getProgress(campaign, 'goods');
  if (getCommonUnit(items)) {
    return `${done} of ${describeTotal(goal, items)} received, ${roundPercentage(percentage)}%`;
  }
  return `${items.filter(isItemComplete).length} of ${items.length} items complete`;
}

/**
 * The goods that a campaign needs, one row for each item. Visitors choose how
 * many they can give, then where and when to collect them. Below are their own
 * pledges.
 *
 * A link with ?give= (see utils/give.js) comes with the quantities already
 * chosen. Without a login, "Log in to pledge" makes such a link, so they are
 * still there afterwards.
 *
 * Its properties are those of MoneyNeed.
 */
function GoodsNeed({
  campaign: latest, canTakePart, myGifts, refresh, holdStatus, liveStart, onChoice,
}) {
  const { isAuthenticated } = useAuth();
  const titleId = useId();
  const title = useRef(null);
  const thanks = useRef(null);

  const gift = useGift({ campaign: latest, refresh, holdStatus });
  const { campaign } = gift;
  const pledge = usePledge({ campaign: latest, gift, onPledged: myGifts.addPledge });
  const { chosen, quantities, step } = pledge;
  const isBusy = gift.state !== 'idle';

  const isActive = campaign.status === 'active';
  const isOpen = canStillGive(campaign, 'goods');
  const isComplete = isNeedComplete(campaign, 'goods');
  // What was chosen stays, also when someone else was faster
  const canGive = canTakePart && (isOpen || chosen.length > 0 || isBusy);
  useGiveLink({ campaign, canGive, pledge, title });
  useLostFocus(thanks, step === 'items');
  const isChosen = canGive && chosen.length > 0;
  useEffect(() => { onChoice(isChosen); }, [onChoice, isChosen]);

  // The pickup step stays until the button has said "Done". Then the new pledge
  // takes its place
  const pledges = useHeld(myGifts.pledges, isBusy);

  return (
    <section ref={gift.box} aria-labelledby={titleId} className="py-4">
      <h3
        ref={title}
        id={titleId}
        tabIndex={-1}
        className="scroll-mt-20 rounded-sm text-lg font-semibold"
      >
        Goods
      </h3>
      <p className="text-sm text-muted-foreground">{describeGoods(campaign)}</p>

      <Items
        items={campaign.items ?? []}
        isChosen={({ name }) => name in quantities}
        render={(item) => (
          <ItemRow
            campaign={campaign}
            item={item}
            latest={latest.items.find(({ name }) => name === item.name)}
            mine={
              canTakePart || myGifts.pledges.length > 0
                ? getMine(myGifts.pledges, item.name)
                : undefined
            }
            isActive={isActive}
            canGive={canGive}
            quantity={quantities[item.name] ?? 0}
            onChange={(quantity) => pledge.setQuantity(item.name, quantity)}
            error={isBusy ? '' : pledge.getItemError(item)}
            isBusy={isBusy}
            liveStart={liveStart}
          />
        )}
      />

      {isActive && !isOpen && !isComplete && (
        <p className="mt-2 text-sm font-semibold">
          All promised. Nothing more to pledge right now.
        </p>
      )}
      {(canGive || gift.thanks) && (
        <PledgeForm
          campaign={campaign}
          pledge={pledge}
          gift={gift}
          canGive={canGive}
          thanksRef={thanks}
        />
      )}
      {isAuthenticated && (
        <MyPledges
          pledges={pledges}
          onChange={() => refresh().then(myGifts.reloadPledges)}
        />
      )}
    </section>
  );
}

/** Fills in the items of a ?give= link, once, and goes to them. */
function useGiveLink({ campaign, canGive, pledge, title }) {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const link = searchParams.getAll('give').join('&');
  const [filledIn, setFilledIn] = useState('');

  useEffect(() => {
    if (!link) return;
    if (canGive && link !== filledIn) {
      const rows = readGive(searchParams, campaign);
      setFilledIn(link);
      if (rows.length > 0) {
        pledge.setQuantities(
          Object.fromEntries(rows.map(({ item, quantity }) => [item, Number(quantity)])),
        );
        title.current.scrollIntoView();
        title.current.focus({ preventScroll: true });
      }
    }
    // Used up, so that a reload or Back doesn't fill it in again. It stays for
    // visitors who still have to log in
    if (!isAuthenticated) return;
    const others = new URLSearchParams(searchParams);
    others.delete('give');
    setSearchParams(others, { replace: true, preventScrollReset: true });
  }, [link, filledIn, canGive, isAuthenticated, campaign, pledge, searchParams, setSearchParams, title]);
}

/**
 * The rows. A long list starts with a few of those that something is needed
 * of, and those that were chosen. Complete ones fold into one line.
 */
function Items({ items, isChosen, render }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isCompleteShown, setIsCompleteShown] = useState(false);
  const isLong = items.length >= LONG_LIST;
  const complete = isLong ? items.filter((item) => isItemComplete(item) && !isChosen(item)) : [];
  const open = items.filter((item) => !complete.includes(item));
  const hasMore = isLong && open.length > SHOWN_FIRST;
  const shown = hasMore && !isExpanded
    ? open.filter((item, i) => i < SHOWN_FIRST || isChosen(item))
    : open;

  return (
    <>
      {/* Below the focus there is room for the line that stays at the bottom */}
      <ul className="divide-y divide-border [&_button]:scroll-mb-40 [&_input]:scroll-mb-40">
        {shown.map((item) => <li key={item.name}>{render(item)}</li>)}
      </ul>
      {hasMore && (
        <Button
          variant="outline"
          size="sm"
          className="my-2"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? 'Show fewer items' : `Show all ${open.length} items`}
        </Button>
      )}
      {complete.length > 0 && (
        <>
          <p className="flex flex-wrap items-center gap-x-2 border-t border-border py-1 text-sm">
            {complete.length} {complete.length === 1 ? 'item' : 'items'} complete.
            <Button
              variant="link"
              size="sm"
              className="px-1"
              aria-expanded={isCompleteShown}
              onClick={() => setIsCompleteShown(!isCompleteShown)}
            >
              {isCompleteShown ? 'Hide' : 'Show'}
              <span className="sr-only"> complete items</span>
            </Button>
          </p>
          {isCompleteShown && (
            <ul className="divide-y divide-border">
              {complete.map((item) => <li key={item.name}>{render(item)}</li>)}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function ItemRow({
  campaign, item, latest, mine, isActive, canGive, quantity, onChange, error, isBusy, liveStart,
}) {
  const { name, unit, needed } = item;
  const received = item.received ?? 0;
  const promised = item.pledged ?? 0;
  const available = getAvailable(item);
  const isComplete = isItemComplete(item);
  const isChoosable = canGive && (available > 0 || quantity > 0);
  const selected = error ? Math.min(quantity, available) : quantity;
  const track = getTrackName(campaign, 'goods', name);
  const format = inUnit(item);

  const progress = `${received} of ${withUnit(needed, unit)} received`;
  const headline = () => {
    if (isComplete) return <Complete />;
    if (!isActive) return progress;
    if (available === 0) return 'All promised';
    return `${withUnit(available, unit)} to go`;
  };
  const facts = [
    (isActive || isComplete) && progress,
    promised > 0 && `${withUnit(promised, unit)} promised`,
  ].filter(Boolean);

  return (
    <NeedRow
      title={name}
      level={4}
      facts={facts.join(', ')}
      headline={headline()}
      after={
        isChoosable
          ? selected > 0 && `${withUnit(available - selected, unit)} after your pledge`
          : undefined
      }
      track={
        <StitchTrack
          name={track}
          need="goods"
          label={`${name} received`}
          goal={needed}
          given={received}
          promised={promised}
          mine={mine && { ...mine, selected: canGive ? selected : 0 }}
          format={format}
          note={
            <LiveNote
              name={track}
              total={(latest?.received ?? 0) + (latest?.pledged ?? 0)}
              start={liveStart}
              describe={(amount) => `${format(amount)} just pledged`}
            />
          }
        />
      }
    >
      {isChoosable && (
        <QuantityField
          name={name}
          unit={unit}
          value={quantity}
          onChange={onChange}
          max={available}
          error={error}
          disabled={isBusy}
        />
      )}
    </NeedRow>
  );
}

/**
 * What was chosen and the next step: where and when to collect it. The line
 * with the items stays at the bottom of the screen while the goods are on it.
 */
function PledgeForm({ campaign, pledge, gift, canGive, thanksRef }) {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { chosen, step, errors } = pledge;
  const isBusy = gift.state !== 'idle';
  const id = useId();
  const box = useRef(null);
  const next = useRef(null);
  const list = useHeld(listItems(chosen), isBusy);
  const label = useHeld(
    chosen.length > 2
      ? describeTotal(
          getCommonUnit(chosen)
            ? chosen.reduce((total, { quantity }) => total + quantity, 0)
            : chosen.length,
          chosen,
        )
      : listItems(chosen),
    isBusy,
  );

  // After what is wrong, or the next step, is on the screen
  const focus = (find) =>
    requestAnimationFrame(() => { find(box.current?.closest('section'))?.focus(); });
  const focusField = (name) => focus(() => document.getElementById(`${id}-${name}`));
  const focusQuantity = () =>
    focus((goods) =>
      goods?.querySelector('[data-slot="quantity-field"] [aria-invalid="true"]') ??
      goods?.querySelector('[data-slot="quantity-field"] input'));

  const handleNext = () => {
    if (!isAuthenticated) {
      const from = chosen.length > 0
        ? toGiveLink(campaign.slug, chosen.map(({ item, quantity }) => ({ name: item, quantity })))
        : location;
      navigate('/login', { state: { from } });
    } else if (pledge.goToPickup()) {
      focusField('address');
    } else {
      focusQuantity();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isBusy) return;
    const problems = pledge.pledge();
    if (problems.items) focusQuantity();
    else if (problems.address) focusField('address');
    else if (problems.date) focusField('date');
  };

  return (
    <div ref={box} className={cn('mt-2', step === 'items' && chosen.length > 0 && 'sticky bottom-0 z-10')}>
      <div className="flex flex-col gap-x-6 gap-y-2 border-t border-border bg-background py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-[2.875rem] min-w-0 sm:min-h-0">
          {!gift.thanks && canGive && (
            <p className="text-sm [overflow-wrap:anywhere]">
              {list ? (
                <>You are pledging <span className="font-semibold">{list}</span></>
              ) : (
                'Choose how many you can give.'
              )}
            </p>
          )}
          <Thanks ref={thanksRef}>{gift.thanks}</Thanks>
          <FieldError className="mt-1">{errors.items}</FieldError>
        </div>
        {step === 'items' && canGive && (
          <Button ref={next} className="w-full sm:w-auto" onClick={handleNext}>
            {isAuthenticated ? 'Choose pickup day' : 'Log in to pledge'}
          </Button>
        )}
      </div>
      {!isAuthenticated && chosen.length > 0 && (
        <p className="bg-background pb-3 text-sm text-muted-foreground">
          Log in to pledge {describeRows(chosen)}. You will come back here.
        </p>
      )}

      {step === 'pickup' && (
        <form onSubmit={handleSubmit} noValidate className={cn(PANEL, PANEL_OPENS)}>
          <div className="grid items-start gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div className="min-w-0">
              <label htmlFor={`${id}-address`} className="mb-1 block text-sm font-semibold">
                Pickup address
              </label>
              <Input
                id={`${id}-address`}
                maxLength={500}
                autoComplete="street-address"
                value={pledge.address}
                onChange={(event) => pledge.setAddress(event.target.value)}
                disabled={isBusy}
                aria-invalid={errors.address ? true : undefined}
                aria-describedby={errors.address ? `${id}-address-error` : undefined}
              />
              <FieldError id={`${id}-address-error`} className="mt-1.5">
                {errors.address}
              </FieldError>
            </div>
            <div className="min-w-0">
              <span id={`${id}-date-label`} className="mb-1 block text-sm font-semibold">
                Preferred collection date
              </span>
              <DatePicker
                id={`${id}-date`}
                labelId={`${id}-date-label`}
                errorId={errors.date ? `${id}-date-error` : undefined}
                value={pledge.date}
                onChange={pledge.setDate}
                min={pledge.first}
                max={pledge.last}
                disabled={isBusy}
              />
              <FieldError id={`${id}-date-error`} className="mt-1.5">
                {errors.date}
              </FieldError>
            </div>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            You will be contacted for collection.
          </p>
          <FieldError className="mt-3">{errors.server}</FieldError>
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button
              variant="outline"
              disabled={isBusy}
              onClick={() => {
                pledge.goBack();
                focus(() => next.current);
              }}
            >
              Back
            </Button>
            <Button
              type="submit"
              state={gift.state}
              className="h-auto min-h-11 max-w-full shrink py-2 whitespace-normal [overflow-wrap:anywhere]"
            >
              Pledge {label}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export { GoodsNeed };
