import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { getStats } from '@/api/stats.api';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatNumber } from '@/utils/format';

/**
 * In this order. A total is only shown once it has reached its minimum, and only
 * the first three of these are.
 */
const STATS = [
  {
    name: 'amountRaised', minimum: 5_000, label: 'raised', Icon: TYPE_ICONS.fundraising, format: formatCurrency,
  },
  { name: 'itemsCollected', minimum: 50, label: 'items collected', Icon: TYPE_ICONS['goods-donation'] },
  { name: 'activeCampaigns', minimum: 5, label: 'active campaigns', Icon: Megaphone },
  { name: 'participants', minimum: 20, label: 'people taking part', Icon: TYPE_ICONS.participation },
];
const MOST = 3;
// A single total would look lost
const FEWEST = 2;

// Kept until the page is reloaded. So after Back they are there, or not, from
// the start, and the page is as high as when it was left
let remembered = null;

/**
 * 34px, and only smaller when a long number, such as ₹12,34,567 on a phone,
 * wouldn't fit its column: a character is at most 0.46 times as wide as high.
 */
function Total({ number, label }) {
  return (
    <div className="shrink-0 whitespace-nowrap">
      {/* Figures as wide as they are, or a 1 starts further right than the label */}
      <strong
        style={{ '--length': number.length }}
        className="block text-[min(2.125rem,calc(100cqw/var(--length)/0.46))] leading-9 font-semibold text-foreground proportional-nums"
      >
        {number}
      </strong>{' '}
      <span className="mt-1 block">{label}</span>
    </div>
  );
}

/**
 * What everyone on Utthan has done so far, always with the real numbers: one
 * panel with a column for each total, and an icon where there is room. On phones
 * there are two columns, and an odd last total is as wide as both.
 *
 * With too few of them to show, also when they can't be loaded, the panel is
 * hidden: the page is complete without it.
 */
function StatsBar() {
  // null while loading
  const [stats, setStats] = useState(remembered);

  useEffect(() => {
    let ignore = false;
    getStats()
      .then(({ data }) => {
        remembered = data.stats;
        if (!ignore) setStats(remembered);
      })
      .catch(() => { if (!ignore) setStats(remembered ?? {}); });
    return () => { ignore = true; };
  }, []);

  const shown = STATS
    .filter(({ name, minimum }) => !stats || stats[name] >= minimum)
    .slice(0, MOST);
  if (shown.length < FEWEST) return null;

  return (
    // 64px below what is above, 56px above what is below
    <section
      aria-label="Platform statistics"
      aria-busy={!stats}
      className="mt-16 mb-14 rounded-xl border border-border bg-card"
    >
      <ul
        // Safari doesn't take a list without bullets for a list
        role="list"
        className="grid grid-cols-2 text-sm text-muted-foreground md:auto-cols-fr md:grid-flow-col md:grid-cols-none"
      >
        {shown.map(({ name, label, Icon, format = formatNumber }) => (
          <li
            key={name}
            // Less on the right on phones, or a longer label doesn't fit
            className="@container border-border px-6 py-5 max-md:pr-2 max-md:even:border-l max-md:nth-[n+3]:border-t max-md:last:odd:col-span-2 max-[22.5rem]:pl-4 md:not-first:border-l"
          >
            {stats ? (
              // As high as the text. An icon without at least 16px between it
              // and the text wraps below it, where it is cut off
              <div className="flex h-[3.9375rem] flex-wrap content-start items-center justify-between gap-x-4 overflow-y-clip">
                <Total number={format(stats[name])} label={label} />
                <Icon size={28} strokeWidth={1.5} absoluteStrokeWidth className="max-md:mr-4" aria-hidden="true" />
              </div>
            ) : (
              <>
                <span className="flex h-9 items-center"><Skeleton className="h-7 w-28" /></span>
                <span className="mt-1 flex h-[1lh] items-center"><Skeleton className="h-4 w-28" /></span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export { StatsBar };
