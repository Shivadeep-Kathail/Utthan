import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { formatCurrency } from '@/utils/format';
import { MAX_ITEMS } from '@/utils/offers';
import { LARGEST_RADIUS } from '@/utils/radius';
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
 */
function UnderstoodOffer({ offer, wanted, onChange, onAdd }) {
  const { items, money, time } = offer;
  const change = (id, changes) =>
    onChange({ items: items.map((item) => (item.id === id ? { ...item, ...changes } : item)) });
  const remove = (id) => onChange({ items: items.filter((item) => item.id !== id) });

  const isListed = ({ name }) =>
    items.some((item) => item.wanted.some((one) => isSame(one, name)));
  const options = wanted.filter((one) => !isListed(one));

  return (
    <section className="give-offer" aria-labelledby="give-offer-title">
      <h2 id="give-offer-title" className="give-title">What you can give</h2>

      {(items.length > 0 || money || time) && (
        <ul className="give-items">
          {items.map((item) => (
            <Item
              key={item.id}
              item={item}
              onChange={(changes) => change(item.id, changes)}
              onRemove={() => remove(item.id)}
            />
          ))}
          {money && (
            <Row
              label={money.amount ? formatCurrency(money.amount) : 'Money'}
              removeLabel="money"
              onRemove={() => onChange({ money: null })}
            />
          )}
          {time && (
            <Row label="Your time" removeLabel="your time" onRemove={() => onChange({ time: false })} />
          )}
        </ul>
      )}

      <div className="give-add">
        {options.length > 0 && items.length < MAX_ITEMS && (
          <Select
            // It only adds, and never shows a choice
            value={null}
            onValueChange={(name) => onAdd(wanted.find((one) => one.name === name))}
          >
            <SelectTrigger className="give-add-select" aria-label="Add something campaigns need">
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

function Row({ label, note, removeLabel, onRemove, children }) {
  return (
    <li className="give-item">
      {children}
      <div className="give-item-text">
        <span className="give-item-name">{label}</span>
        {note && <span className="give-item-note">{note}</span>}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onRemove}
        aria-label={`Remove ${removeLabel}`}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

function Item({ item, onChange, onRemove }) {
  const { words, quantity, unit, wanted } = item;
  if (wanted.length === 0) {
    return (
      <Row
        label={words}
        note={`Nobody within ${LARGEST_RADIUS} km is asking for this right now.`}
        removeLabel={words}
        onRemove={onRemove}
      />
    );
  }

  const isOwnName = wanted.length === 1 && isSame(wanted[0], words);
  return (
    <Row
      label={words}
      note={isOwnName ? '' : `Campaigns call it ${listNames(wanted)}`}
      removeLabel={words}
      onRemove={onRemove}
    >
      <div className="give-item-amount">
        <Input
          type="number"
          min="1"
          step="1"
          placeholder="Qty"
          value={quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
          aria-label={`Quantity of ${words}`}
        />
        <Select items={UNIT_OPTIONS} value={unit} onValueChange={(value) => onChange({ unit: value })}>
          <SelectTrigger className="w-full" aria-label={`Unit of ${words}`}>
            <SelectValue placeholder="Unit" />
          </SelectTrigger>
          <SelectContent>
            {UNIT_OPTIONS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </Row>
  );
}

export { UnderstoodOffer };
