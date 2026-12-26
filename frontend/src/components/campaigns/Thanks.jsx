import { cn } from '@/lib/utils';

/**
 * The thank-you text after a gift. It is always there, also when it is empty,
 * so that screen readers read what appears in it and nothing moves. Give it a
 * height with `className`.
 */
function Thanks({ ref, children, className }) {
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role="status"
      className={cn('rounded-sm text-sm font-semibold', className)}
    >
      {children && (
        <span className="animate-in duration-200 fade-in-0">{children}</span>
      )}
    </p>
  );
}

export { Thanks };
