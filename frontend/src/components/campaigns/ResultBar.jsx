import { useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Above a list of campaigns: how many there are, and the chosen filters, each
 * with a button that takes it back. `chips` are { name, label }. The children
 * are at the end of the line.
 */
function ResultBar({ text, chips, canClear, onRemove, onClear, children }) {
  const status = useRef(null);
  /** The pressed button goes, so the focus moves to what changes: the number. */
  const andFocus = (action) => () => {
    action();
    status.current.focus({ preventScroll: true });
  };

  return (
    <div className="mt-6 mb-4 flex min-h-11.5 flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="sr-only">Results</h2>
      <p ref={status} tabIndex={-1} role="status" className="rounded-sm font-semibold">
        {text}
      </p>
      {chips.length > 0 && (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label="Chosen filters">
          {chips.map(({ name, label }) => (
            <li key={name} className="min-w-0">
              <Button
                variant="secondary"
                size="sm"
                className="max-w-full font-normal [&>span]:min-w-0"
                aria-label={`Remove filter ${label}`}
                onClick={andFocus(() => onRemove(name))}
              >
                <span className="truncate">{label}</span>
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {canClear && (
        <Button variant="link" size="sm" className="px-1" onClick={andFocus(onClear)}>
          Clear filters
        </Button>
      )}
      {children && <div className="ml-auto">{children}</div>}
    </div>
  );
}

export { ResultBar };
