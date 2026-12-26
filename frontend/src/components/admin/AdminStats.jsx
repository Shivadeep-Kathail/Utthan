import { useEffect, useState } from 'react';
import { getAdminStats } from '@/api/admin.api';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatNumber } from '@/utils/format';

const STATS = [
  { name: 'awaitingReview', label: 'Awaiting review' },
  { name: 'flagged', label: 'Flagged' },
  { name: 'newThisWeek', label: 'New campaigns this week' },
  { name: 'raisedThisMonth', label: 'Raised this month', format: formatCurrency },
];

/**
 * The numbers at the top of the admin panel. A new `refreshKey` loads them
 * again. The old ones stay until then, but not when loading fails: a dash is
 * better than a number that may be wrong.
 */
function AdminStats({ refreshKey }) {
  // null while loading for the first time, empty when they can't be loaded
  const [stats, setStats] = useState(null);

  useEffect(() => {
    let ignore = false;
    getAdminStats()
      .then(({ data }) => { if (!ignore) setStats(data.stats); })
      .catch(() => { if (!ignore) setStats({}); });
    return () => { ignore = true; };
  }, [refreshKey]);

  const show = (name, format) => {
    // As high as a number, so nothing below moves
    if (!stats) return <Skeleton className="h-[1lh] w-12" />;
    return stats[name] === undefined ? '—' : format(stats[name]);
  };

  return (
    <section aria-label="Overview" aria-busy={!stats}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATS.map(({ name, label, format = formatNumber }) => (
          <div
            key={name}
            className="flex flex-col justify-between gap-1 rounded-lg border border-border p-3"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold text-foreground tabular-nums">
              {show(name, format)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export { AdminStats };
