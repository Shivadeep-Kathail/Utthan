import { useEffect, useState } from 'react';
import { getStats } from '@/api/stats.api';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatNumber } from '@/utils/format';

const STATS = [
  { name: 'amountRaised', one: 'Raised', other: 'Raised', format: formatCurrency },
  { name: 'activeCampaigns', one: 'Active campaign', other: 'Active campaigns' },
  { name: 'participants', one: 'Person taking part', other: 'People taking part' },
  { name: 'itemsCollected', one: 'Item collected', other: 'Items collected' },
];

/**
 * What everyone on Utthan has done so far, below the hero.
 *
 * A number that is still zero is left out. Without any numbers, also when they
 * can't be loaded, the whole row is hidden: the page is complete without it.
 */
function StatsBar() {
  // null while loading
  const [stats, setStats] = useState(null);

  useEffect(() => {
    let ignore = false;
    getStats()
      .then(({ data }) => { if (!ignore) setStats(data.stats); })
      .catch(() => { if (!ignore) setStats({}); });
    return () => { ignore = true; };
  }, []);

  const shown = STATS.filter(({ name }) => !stats || stats[name] > 0);
  if (shown.length === 0) return null;

  return (
    <section
      id="stats-bar"
      className="stats-bar"
      aria-label="Platform statistics"
      aria-busy={!stats}
    >
      <div className="stats-bar-inner">
        {shown.map(({ name, one, other, format = formatNumber }) => (
          <div key={name} className="stat-item">
            <span className="stat-value">
              {stats ? format(stats[name]) : <Placeholder className="w-20" />}
            </span>
            <span className="stat-label">
              {stats ? (stats[name] === 1 ? one : other) : <Placeholder className="w-28" />}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Lower than the line it is on, so nothing moves when the text arrives. */
function Placeholder({ className }) {
  return (
    <Skeleton className={`inline-block h-[0.8em] bg-foreground/10 ${className}`} />
  );
}

export default StatsBar;
