import { cn } from '@/lib/utils';

/**
 * Shown where a list would be. `children` says what to do next, and `action`
 * is the button or link that does it.
 */
function EmptyState({ icon: Icon, title, children, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-xl border border-dashed border-input px-6 py-10 text-center',
        className,
      )}
    >
      {Icon && <Icon className="size-7 text-muted-foreground" aria-hidden="true" />}
      <div className="max-w-md space-y-1">
        <p className="text-lg font-semibold">{title}</p>
        {children && <div className="text-sm text-muted-foreground">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export { EmptyState };
