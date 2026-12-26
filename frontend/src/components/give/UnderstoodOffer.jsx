import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuantityField } from '@/components/ui/quantity-field';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { CAN_HOVER, useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import { capitalize, formatCurrency } from '@/utils/format';
import { MAX_ITEMS } from '@/utils/offers';
import { UNITS } from '@/utils/units';

const UNIT_OPTIONS = UNITS.map((unit) => ({ value: unit, label: unit }));
const MAX_NAMES = 3;

/** Blankets, Warm blankets and 2 more */
const listNames = (names) => {
  const more = names.length - MAX_NAMES;
  const listed = names.slice(0, MAX_NAMES).join(', ');
  return more > 0 ? `${listed} and ${more} more` : listed;
};

const isSame = (one, other) => one.trim().toLowerCase() === other.trim().toLowerCase();

/**
 * What we understood, so that it can be corrected. Things can also be added
 * from `wanted`, the list of what campaigns need. That works without the AI.
 * It stands below the sentence, in the same panel.
 *
 * - title:       "We understood", unless nothing was read
 * - headingRef:  gets the focus when a button goes
 * - active:      the id of the item whose words in the sentence are pointed at.
 *                Its name is underlined, like them
 * - onActivate:  gets the id of the item that is pointed at or has the focus,
 *                and null afterwards
 * - children:    a message instead of the list
 */
function UnderstoodOffer({
  ref, headingRef, title, offer, wanted, active, onActivate, onChange, onAdd, children,
}) {
  const { items, money, time } = offer;
  const isNothing = items.length === 0 && !money && !time;
  const change = (id, changes) =>
    onChange({ items: items.map((item) => (item.id === id ? { ...item, ...changes } : item)) });

  const remove = (changes) => {
    onActivate(null);
    onChange(changes);
    // The pressed button goes with its row
    headingRef.current.focus({ preventScroll: true });
  };

  const isListed = ({ name }) =>
    items.some((item) => item.wanted.some((one) => isSame(one, name)));
  const options = items.length < MAX_ITEMS ? wanted.filter((one) => !isListed(one)) : [];
  const canAdd = options.length > 0 || !money || !time;

  return (
    <section
      ref={ref}
      // On a phone the page scrolls to it. Below it is the button to the matches
      className="mt-5 flex scroll-mt-20 scroll-mb-24 flex-col gap-4 border-t border-border pt-5"
      aria-labelledby="give-offer-title"
    >
      <h2
        ref={headingRef}
        id="give-offer-title"
        tabIndex={-1}
        className="self-start rounded-sm text-lg font-semibold"
      >
        {title}
      </h2>
      {children}

      {isNothing && !children && (
        <p className="text-sm text-muted-foreground">
          Add what you have, and see who needs it.
        </p>
      )}
      {!isNothing && (
        <ul className={cn('@container -mt-3 divide-y divide-border', canAdd ? 'border-b border-border' : '-mb-3')}>
          {items.map((item) => (
            <Item
              key={item.id}
              item={item}
              isActive={item.id === active}
              onActivate={onActivate}
              onChange={(changes) => change(item.id, changes)}
              onRemove={() => remove({ items: items.filter(({ id }) => id !== item.id) })}
            />
          ))}
          {money && (
            <Row
              label={money.amount ? formatCurrency(money.amount) : 'Money'}
              removeLabel="money"
              onRemove={() => remove({ money: null })}
            />
          )}
          {time && (
            <Row label="Your time" removeLabel="your time" onRemove={() => remove({ time: false })} />
          )}
        </ul>
      )}

      <div className="flex flex-wrap gap-2" hidden={!canAdd}>
        {options.length > 0 && (
          <Select
            // It only adds, and never shows a choice
            value={null}
            onValueChange={(name) => onAdd(wanted.find((one) => one.name === name))}
          >
            <SelectTrigger className="max-w-full" aria-label="Add something campaigns need">
              <SelectValue placeholder="Add something campaigns need" />
            </SelectTrigger>
            <SelectContent className="w-max max-w-(--available-width) min-w-(--anchor-width)">
              {options.map(({ name }) => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!money && (
          <Button type="button" variant="outline" onClick={() => onChange({ money: { amount: null } })}>
            Add money
          </Button>
        )}
        {!time && (
          <Button type="button" variant="outline" onClick={() => onChange({ time: true })}>
            Add my time
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * One line of the list. The children are its quantity: below the name in a
 * narrow list, and otherwise next to it.
 */
function Row({
  label, note, removeLabel, isActive = false, onRemove, children, ...props
}) {
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 @min-[36rem]:grid-cols-[minmax(0,1fr)_auto_auto]"
      {...props}
    >
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p
          className={cn(
            'font-semibold underline decoration-transparent decoration-2 underline-offset-4 transition-colors',
            isActive && 'decoration-foreground',
          )}
        >
          {label}
        </p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children && (
        <div className="col-span-2 row-start-2 flex flex-wrap gap-2 @min-[36rem]:col-span-1 @min-[36rem]:col-start-2 @min-[36rem]:row-start-1">
          {children}
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="-mr-3 self-start @min-[36rem]:col-start-3 @min-[36rem]:self-center"
        onClick={onRemove}
        aria-label={`Remove ${removeLabel}`}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

function Item({ item, isActive, onActivate, onChange, onRemove }) {
  const { id, words, quantity, unit, wanted } = item;
  const canHover = useMediaQuery(CAN_HOVER);
  const activate = () => onActivate(id);
  const deactivate = () => onActivate(null);
  const row = {
    label: capitalize(words),
    removeLabel: words,
    isActive,
    onRemove,
    'data-item': id,
    ...(canHover && { onMouseEnter: activate, onMouseLeave: deactivate }),
    // A tap anywhere on it gives it the focus, and one somewhere else takes it.
    // Some phones only do so where something can be clicked
    tabIndex: -1,
    onClick: activate,
    onFocus: activate,
    onBlur: deactivate,
  };

  if (wanted.length === 0) {
    // By no campaign within the largest distance
    return <Row {...row} note="Not needed nearby" />;
  }

  const isOwnName = wanted.length === 1 && isSame(wanted[0], words);
  return (
    <Row {...row} note={isOwnName ? '' : `Campaigns call it ${listNames(wanted)}`}>
      <QuantityField
        name={words}
        // Room for 1,00,000. Here there is no need that limits it
        className="[&_input]:w-18"
        min={1}
        // Empty when they didn't say how many
        value={quantity === '' ? null : Number(quantity)}
        onChange={(value) => onChange({ quantity: value === 0 ? '' : String(value) })}
      />
      <Select items={UNIT_OPTIONS} value={unit} onValueChange={(value) => onChange({ unit: value })}>
        <SelectTrigger className="w-28" aria-label={`Unit of ${words}`}>
          <SelectValue placeholder="Unit" />
        </SelectTrigger>
        <SelectContent>
          {UNIT_OPTIONS.map(({ value, label }) => (
            <SelectItem key={value} value={value}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Row>
  );
}

export { UnderstoodOffer };
