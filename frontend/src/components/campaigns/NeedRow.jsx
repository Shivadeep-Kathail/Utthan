import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * One thing a campaign needs: what it is and how far it is, its stitches, and
 * what the visitor can do. Side by side from 960px on. Below that, the stitches
 * have the full width under the rest. With very large text on a phone, all of
 * it is one below the other, or the name would break into single letters.
 *
 * - title:     its name, a heading of `level` 3 or 4
 * - titleRef:  lets the heading get the focus, for a link that leads to it
 * - facts:     what came in
 * - headline:  what matters most now, such as "12 to go"
 * - after:     what that will be after your gift. '' keeps its line free, so
 *              nothing moves when it appears. Leave it out where nobody can give
 * - track:     a <StitchTrack>
 * - children:  the button or the quantity field
 */
function NeedRow({
  title, titleId, titleRef, level = 3, facts, headline, after, track, children,
}) {
  const Heading = `h${level}`;
  const isMain = level === 3;
  const canChange = after !== undefined;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 py-4 max-[18rem]:block max-[18rem]:space-y-1.5 min-[60rem]:grid-cols-[15.5rem_minmax(0,1fr)_12rem] min-[60rem]:grid-rows-[auto_1fr] min-[60rem]:gap-x-8 min-[60rem]:gap-y-0">
      <div className="min-w-0">
        <Heading
          ref={titleRef}
          id={titleId}
          tabIndex={titleRef && -1}
          className={cn('w-fit max-w-full scroll-mt-20 rounded-sm font-semibold', isMain ? 'text-lg' : 'text-base')}
        >
          {title}
        </Heading>
        {facts && (
          <p
            className={cn(
              'text-xs text-muted-foreground',
              // Next to a button it soon needs a second line on phones
              children && 'min-h-[2lh] min-[60rem]:min-h-0',
            )}
          >
            {facts}
          </p>
        )}
      </div>
      <p
        className={cn(
          'col-span-2 row-start-2 min-w-0 font-semibold min-[60rem]:col-span-1',
          isMain ? 'text-xl' : 'text-lg',
          canChange && (isMain ? 'min-h-[2lh]' : 'min-[60rem]:min-h-[2lh]'),
        )}
      >
        {headline}
        {after && (
          <>, <span className="inline-block text-sm font-normal">{after}</span></>
        )}
      </p>
      <div className="col-span-2 row-start-3 min-w-0 min-[60rem]:col-span-1 min-[60rem]:col-start-2 min-[60rem]:row-span-2 min-[60rem]:row-start-1">
        {track}
      </div>
      <div className="col-start-2 row-start-1 justify-self-end max-[18rem]:justify-self-stretch min-[60rem]:col-start-3 min-[60rem]:row-span-2">
        {children}
      </div>
    </div>
  );
}

/** The box under a row in which a gift is made, and how it opens. */
const PANEL = 'mb-5 rounded-xl border border-border bg-card p-4 md:p-5';
const PANEL_OPENS = 'animate-in duration-200 fade-in-0 slide-in-from-top-2';

/**
 * Two columns inside such a box, when it is also an `@container` and wide
 * enough: the second one starts where the stitches of the row start.
 */
const PANEL_GRID =
  '@min-[55rem]:grid @min-[55rem]:grid-cols-[calc(14.25rem-1px)_minmax(0,1fr)] @min-[55rem]:gap-x-8';

/** What a complete need says instead of how much is to go. */
function Complete() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden="true" />
      Complete
    </span>
  );
}

export { NeedRow, Complete, PANEL, PANEL_GRID, PANEL_OPENS };
