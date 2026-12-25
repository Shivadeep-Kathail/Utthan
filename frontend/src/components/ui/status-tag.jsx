import { Check, CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  neutral: { look: 'bg-muted text-foreground' },
  // Progress and not a message, so without a colour
  done: { icon: Check, look: 'bg-muted text-foreground' },
  success: { icon: CircleCheck, look: 'bg-success-tint text-success' },
  warning: { icon: Clock, look: 'bg-warning-tint text-warning' },
  error: { icon: CircleAlert, look: 'bg-destructive-tint text-destructive' },
};

/**
 * The status of a campaign, donation, pledge or account in one or two words.
 * `tone` comes from CAMPAIGN_STATUS, PLEDGE_STATUS or getDonationStatus().
 */
function StatusTag({ tone = 'neutral', className, children }) {
  const { icon: Icon, look } = TONES[tone];

  return (
    <span
      data-slot="status-tag"
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        look,
        className,
      )}
    >
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

export { StatusTag };
