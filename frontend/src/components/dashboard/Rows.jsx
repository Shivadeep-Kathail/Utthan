import { useRef, useState } from 'react';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLostFocus } from '@/hooks/useLostFocus';
import { cn } from '@/lib/utils';

/** The box around the rows of a list, with a line between them. */
const ROWS = 'divide-y divide-border overflow-hidden rounded-xl border border-border bg-card';

function Rows({ className, ...props }) {
  return <ul className={cn(ROWS, className)} {...props} />;
}

/**
 * One row: what it is, and `end` with what belongs to it or can be done. On
 * phones `end` is below the rest, or stays beside it with `isShort`, but not
 * with very large text.
 *
 * It can get the focus when the row next to it goes, see focusNextTo.
 */
function Row({ end, isShort = false, className, children, ...props }) {
  return (
    <li
      tabIndex={-1}
      className={cn(
        'flex gap-x-4 gap-y-3 p-4 focus-visible:-outline-offset-2',
        isShort ? 'items-center max-[20rem]:flex-col max-[20rem]:items-start' : 'flex-col sm:flex-row sm:items-center',
        className,
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {end && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">{end}</div>
      )}
    </li>
  );
}

/** The shape of such a list. Not there at once, so a quick answer doesn't flash. */
function RowsSkeleton({ count = 3 }) {
  return (
    <div className={cn(ROWS, 'appears-late')} aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-3/5 max-w-72" />
            <Skeleton className="h-4 w-2/5 max-w-40" />
          </div>
          <Skeleton className="h-9 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Why a list isn't there. `source` comes from useList. */
function ListError({ title, source }) {
  return (
    <Notice
      look="error"
      title={title}
      action={
        <Button
          variant="outline"
          state={source.isLoading ? 'sending' : 'idle'}
          sendingLabel="Loading…"
          onClick={source.reload}
        >
          Try again
        </Button>
      }
    >
      {source.error.message}
    </Notice>
  );
}

/**
 * A list from useList, or what is there without it: its shape while it is
 * loading, or why it couldn't be loaded. Each list on a page fails by itself.
 *
 * - failed:    the title of the error, "Your campaigns couldn't be loaded"
 * - skeleton:  another shape than rows
 * - children:  gets the list
 */
function Loaded({ source, failed, skeleton = <RowsSkeleton />, children }) {
  const { list, error } = source;
  const [hasFailed, setHasFailed] = useState(false);
  if (error && !hasFailed) setHasFailed(true);

  // "Try again" goes when it has worked
  const box = useRef(null);
  useLostFocus(box, hasFailed && list !== null);

  const getContent = () => {
    if (list) return children(list);
    return error ? <ListError title={failed} source={source} /> : skeleton;
  };
  return <div ref={box} tabIndex={-1} className="rounded-xl">{getContent()}</div>;
}

export { ListError, Loaded, Row, Rows, RowsSkeleton, ROWS };
