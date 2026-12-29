import { CalendarClock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { describeOnCard } from '@/utils/eventTime';
import { asksFor } from '@/utils/needs';

/** When people help, in a list. Nothing for a campaign that needs nobody. */
function CardDate({ campaign, className }) {
  if (!asksFor(campaign, 'people')) return null;

  return (
    <p className={cn('flex items-start gap-1.5 text-xs text-muted-foreground', className)}>
      {/* As high as a line, so it is in the middle of the first one */}
      <CalendarClock className="h-[1lh] w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{describeOnCard(campaign)}</span>
    </p>
  );
}

export { CardDate };
