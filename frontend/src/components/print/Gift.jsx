import { formatList } from '@/utils/format';
import { describeItem } from '@/utils/units';
import { cn } from '@/lib/utils';

const STITCHES = 20;
const MOST_IN_A_LINE = 3;

/**
 * A line of stitches, because this gift is theirs. It says nothing, so it is
 * hidden from screen readers. Each one is only a border, because browsers leave
 * out backgrounds when they print. On phones there are fewer, or they would be
 * squares.
 */
function Stitches() {
  return (
    <div className="sheet-stitches mt-4 flex gap-[4px]" aria-hidden="true">
      {Array.from({ length: STITCHES }, (_, i) => (
        <span
          key={i}
          className={cn(
            'flex-1 rounded-[3px] border-[4px] border-primary',
            i >= STITCHES / 2 && 'max-[32rem]:hidden',
          )}
        />
      ))}
    </div>
  );
}

/** 2 × Blankets, where the × stays with what is next to it at the end of a line. */
const writeItem = (item) => describeItem(item).replace(' × ', '\u00A0×\u00A0');

/**
 * An amount of money, as large as there is room for: it must not continue on
 * the next line, where ₹2,500 could be read as ₹2,5. A character is a little
 * more than half as wide as it is high.
 */
function Amount({ children }) {
  return (
    <div className="@container mt-10">
      <p
        className="leading-tight font-semibold text-[length:clamp(1.25rem,calc(160cqi/var(--characters)),4.5rem)]"
        style={{ '--characters': children.length }}
      >
        {children}
      </p>
    </div>
  );
}

/** What was given: large for a few items, and a list for more. */
function Items({ items }) {
  if (items.length <= MOST_IN_A_LINE) {
    return (
      <div className="@container mt-10">
        <p className="leading-tight font-semibold [overflow-wrap:anywhere] text-[length:clamp(1.25rem,12cqi,2.875rem)]">
          {formatList(items.map(writeItem))}
        </p>
      </div>
    );
  }
  return (
    <ul className="mt-10 gap-x-8 text-lg font-semibold min-[32rem]:columns-2">
      {items.map((item, i) => (
        // The same item can be in it twice
        <li key={i} className="break-inside-avoid pb-1.5 [overflow-wrap:anywhere]">
          {writeItem(item)}
        </li>
      ))}
    </ul>
  );
}

/** Who gave it, and to what. The campaign is null when it was erased. */
function GivenBy({ donor, campaign }) {
  return (
    <p className="mt-3 text-lg [overflow-wrap:anywhere]">
      given by <span className="font-semibold">{donor}</span> to{' '}
      {campaign
        ? <span className="font-semibold">{campaign}</span>
        : 'a campaign that no longer exists'}
    </p>
  );
}

/** At the bottom of every acknowledgement. */
function NoTaxReceipt() {
  return <p>This is not a tax receipt and can&apos;t be used to claim a tax deduction.</p>;
}

export { Amount, GivenBy, Items, NoTaxReceipt, Stitches };
