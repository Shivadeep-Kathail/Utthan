import { useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { capitalize } from '@/utils/format';
import { cn } from '@/lib/utils';

const SHOWN_FIRST = 5;

const LIST = 'divide-y divide-border';
// The space above the first row is enough below a heading
const AROUND = '@container flow-root -mt-3';
// With very large text on a phone, the two groups are one below the other
const ROW =
  'flex items-baseline justify-between gap-x-6 gap-y-3 py-4.5 transition-none max-[20rem]:flex-col';

const TONES = {
  neutral: 'text-muted-foreground',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-destructive',
};

/** Where a row ends, without the line below it. */
const getEnd = (row) =>
  row.getBoundingClientRect().bottom - parseFloat(getComputedStyle(row).borderBottomWidth);

/**
 * An amount of money in the colour of its `tone`. The colour is never the only
 * sign, so the status has to be there too, at least for screen readers.
 */
function GiftAmount({ tone, children }) {
  return <p className={cn('text-lg font-semibold', TONES[tone])}>{children}</p>;
}

/** The status of a gift as plain text. A StatusTag in every row would be too much. */
function GiftStatus({ status: { label, tone } }) {
  return <p className={cn('text-sm', TONES[tone])}>{label}</p>;
}

/**
 * One gift: `name` with the `details` below it, and at the right `children`,
 * which are never wrapped or squeezed. In a row only an amount is bold.
 */
function GiftRow({ name, details, children, ...props }) {
  return (
    <li tabIndex={-1} className={ROW} {...props}>
      <div className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
        <p className="text-base">{name}</p>
        <div className="text-sm text-muted-foreground">{details}</div>
      </div>
      <div className="shrink-0 space-y-1.5 text-right whitespace-nowrap max-[20rem]:text-left">
        {children}
      </div>
    </li>
  );
}

/** Whether a list is open. It opens by itself when another gift in it `isNeeded`. */
function useOpen(gifts, isNeeded) {
  const [isOpen, setIsOpen] = useState(false);
  const needed = isNeeded ? gifts.filter(isNeeded).map(({ _id }) => _id).join() : '';
  const [neededBefore, setNeededBefore] = useState('');
  if (needed !== neededBefore) {
    setNeededBefore(needed);
    if (needed) setIsOpen(true);
  }
  return [isOpen, setIsOpen];
}

/**
 * What somebody gave, money or goods, with only a line between the rows. The
 * first five, and a last row to show all of them or fewer again.
 *
 * Where the two panels are beside each other, a list that is opened keeps its
 * height and scrolls inside it, so that nothing else moves. Elsewhere it gets
 * longer: a part that scrolls inside a page that scrolls is a trap for a finger.
 *
 * - label:    what the list is called
 * - showAll:  what the last row says, such as [6, 'donations']. Without it, all
 *             of them are there from the start
 * - isNeeded: whether a gift has to be seen. The list opens for it
 * - children: gets a gift and returns its GiftRow
 */
function GiftList({ label, gifts, showAll, isNeeded, children }) {
  const others = showAll ? gifts.slice(SHOWN_FIRST) : [];
  const [isOpen, setIsOpen] = useOpen(others, isNeeded);

  const isWide = useMediaQuery(WIDE);
  const isScrolling = isWide && isOpen && others.length > 0;
  const box = useRef(null);
  const rows = useRef(null);
  useLayoutEffect(() => {
    if (!isScrolling) return undefined;
    const measure = () => {
      const { children: all } = rows.current;
      const height = getEnd(all[SHOWN_FIRST - 1]) - all[0].getBoundingClientRect().top;
      box.current.style.setProperty('--list-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rows.current);
    return () => observer.disconnect();
  }, [isScrolling]);

  /** The first new row gets the focus. Only the list scrolls to it, not the page. */
  const open = () => {
    flushSync(() => setIsOpen(true));
    const row = rows.current.children[SHOWN_FIRST];
    row.focus({ preventScroll: isWide });
    if (!isWide) return;
    // From where it was left the last time, so that it is the last one that is
    // seen, or starts at the top if it is higher than that
    const { top, bottom } = box.current.getBoundingClientRect();
    box.current.scrollTop += Math.min(row.getBoundingClientRect().top - top, getEnd(row) - bottom);
  };

  /** The button stays where it is in the window, also when many rows above it go. */
  const close = ({ currentTarget: button }) => {
    const { top } = button.getBoundingClientRect();
    flushSync(() => setIsOpen(false));
    window.scrollBy({ top: button.getBoundingClientRect().top - top, behavior: 'instant' });
  };

  return (
    <>
      <div className={AROUND}>
        {/* Without a transition, or with less motion it is measured a moment too early */}
        <div
          ref={box}
          className={cn('transition-none', isScrolling && 'scrolls-inside')}
          {...(isScrolling && { role: 'region', 'aria-label': label, tabIndex: 0 })}
        >
          <ul ref={rows} aria-label={label} className={LIST}>
            {(isOpen ? gifts : gifts.slice(0, gifts.length - others.length)).map((gift) => children(gift))}
          </ul>
        </div>
      </div>
      {others.length > 0 && (
        <div className="border-t border-border pt-2">
          <Button
            variant="link"
            className="justify-start border-x-0 px-0 text-left text-sm font-normal max-[12rem]:px-0"
            onClick={isOpen ? close : open}
          >
            {isOpen ? (
              <span>Show fewer<span className="sr-only"> {showAll[1]}</span></span>
            ) : `Show all ${showAll.join(' ')}`}
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * Gifts that never arrived. They gave nothing, so there is only a line that says
 * how many there are, and their list on request.
 *
 * - noun, missed: what they are and what didn't happen to them, such as
 *                 'payment' and 'completed'
 * - isNeeded, children: the same as in a GiftList
 */
function MissedGifts({ gifts, noun, missed, isNeeded, children }) {
  const [isOpen, setIsOpen] = useOpen(gifts, isNeeded);
  const id = useId();
  if (gifts.length === 0) return null;
  const isOne = gifts.length === 1;

  return (
    <>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <span id={`${id}-count`}>
          {gifts.length} {isOne ? `${noun} wasn't` : `${noun}s weren't`} {missed}.
        </span>
        <Button
          variant="link"
          size="sm"
          className="border-x-0 px-0 font-normal max-[12rem]:px-0"
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          // Money and goods can both have such a button
          aria-describedby={`${id}-count`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'Hide' : 'Show'} {isOne ? 'it' : 'them'}
        </Button>
      </p>
      {isOpen && (
        <div id={id} className="mt-3">
          <GiftList label={`${capitalize(noun)}s that weren't ${missed}`} gifts={gifts}>{children}</GiftList>
        </div>
      )}
    </>
  );
}

/** The shape of such a list. Not there at once, so a quick answer doesn't flash. */
function GiftListSkeleton() {
  return (
    <div className={cn(LIST, '-mt-3 appears-late')} aria-busy="true">
      {[1, 2, 3].map((i) => (
        <div key={i} className={ROW}>
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-6 w-3/5 max-w-72" />
            <Skeleton className="h-5 w-2/5 max-w-40" />
          </div>
          <Skeleton className="h-6 w-20" />
        </div>
      ))}
    </div>
  );
}

export { GiftAmount, GiftList, GiftListSkeleton, GiftRow, GiftStatus, MissedGifts };
