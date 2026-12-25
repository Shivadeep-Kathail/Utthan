import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

const LOOKS = {
  neutral: { icon: Info, box: 'border-border bg-card', mark: 'text-foreground' },
  success: { icon: CircleCheck, box: 'border-success/50 bg-success-tint', mark: 'text-success' },
  warning: { icon: TriangleAlert, box: 'border-warning/50 bg-warning-tint', mark: 'text-warning' },
  error: { icon: CircleAlert, box: 'border-destructive/50 bg-destructive-tint', mark: 'text-destructive' },
};

/**
 * Says something about the page or a part of it, such as "This campaign has
 * ended". It can't be closed, because it stays true.
 *
 * - look:   'neutral', 'success', 'warning' or 'error'
 * - title:  the message in a few words
 * - children: more about it, optional
 * - action: at most one button or link
 *
 * Screen readers read warnings and errors at once, and the others when they
 * have finished.
 */
function Notice({ look = 'neutral', title, children, action, className }) {
  const { icon: Icon, box, mark } = LOOKS[look];
  const isUrgent = look === 'warning' || look === 'error';

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border px-4 py-3 text-foreground',
        box,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-2.5">
        <Icon className={cn('mt-0.75 size-5 shrink-0', mark)} aria-hidden="true" />
        <div className="min-w-0 text-sm">
          <p className="text-base font-semibold">{title}</p>
          {children}
        </div>
      </div>
      {action}
    </div>
  );
}

export { Notice };
