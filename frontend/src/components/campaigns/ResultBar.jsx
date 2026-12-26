import { useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The chosen filters, each with a button that takes it back. */
function Chips({ chips, onRemove, tagClassName }) {
  return (
    <ul className="flex min-w-0 flex-wrap gap-2" aria-label="Chosen filters">
      {chips.map(({ name, label }) => (
        <li key={name} className="min-w-0">
          <Button
            variant="secondary"
            size="sm"
            className={cn(
              'max-w-full font-normal [&>span]:min-w-0', name === 'tag' && tagClassName,
            )}
            aria-label={`Remove filter ${label}`}
            onClick={(event) => onRemove(name, event)}
          >
            <span className="truncate">{label}</span>
            <X aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Above a list of campaigns: how many there are, and the chosen filters.
 * `chips` are { name, label }.
 *
 * From 960px on, the children are menus at the end of the same row. Only when
 * the chips have no room between the two, they go below the number. `numberSpace`
 * is a minimum width: with room for three digits, the chips don't move when the
 * number changes.
 */
function ResultBar({
  text, chips, canClear, onRemove, onClear, numberSpace, menusClassName, children,
}) {
  const status = useRef(null);
  const focusNumber = () => status.current.focus({ preventScroll: true });
  const clear = () => {
    onClear();
    // The pressed button goes, so the focus moves to what changes
    focusNumber();
  };

  const number = (
    <>
      <h2 className="sr-only">Results</h2>
      <p ref={status} tabIndex={-1} role="status" className="rounded-sm font-semibold">
        {text}
      </p>
    </>
  );

  if (!children) {
    const remove = (name) => {
      onRemove(name);
      focusNumber();
    };
    return (
      <div className="mt-6 mb-4 flex min-h-11.5 flex-wrap items-center gap-x-3 gap-y-2">
        {number}
        {chips.length > 0 && <Chips chips={chips} onRemove={remove} />}
        {canClear && (
          <Button variant="link" size="sm" className="px-1" onClick={clear}>Clear filters</Button>
        )}
      </div>
    );
  }

  const removeAndGoOn = (name, { currentTarget }) => {
    const next = currentTarget.closest('li').nextElementSibling?.querySelector('button');
    onRemove(name);
    if (next) next.focus({ preventScroll: true });
    else focusNumber();
  };
  return (
    <div className="mt-6 mb-4 flex flex-wrap items-start gap-x-4 gap-y-1">
      <div className={cn('flex flex-1 flex-wrap items-center gap-x-4 gap-y-1', numberSpace)}>
        <div className={cn('flex min-h-11 items-center', numberSpace)}>{number}</div>
        {canClear && (
          // Below the number, it can be wider than the space beside the menus
          <div className="flex shrink-0 items-center gap-4">
            {chips.length > 0 && (
              <Chips chips={chips} onRemove={removeAndGoOn} tagClassName="max-w-50" />
            )}
            <Button variant="link" size="sm" className="-mx-1 px-1" onClick={clear}>
              Clear filters
            </Button>
          </div>
        )}
      </div>
      <MenuRow className={menusClassName}>{children}</MenuRow>
    </div>
  );
}

/** Quiet menus. Their words and arrows are in line with the cards, not their fill. */
function MenuRow({ className, children }) {
  return (
    <div className={cn('-mx-2 flex min-w-0 flex-wrap items-center gap-x-4', className)}>
      {children}
    </div>
  );
}

export { MenuRow, ResultBar };
