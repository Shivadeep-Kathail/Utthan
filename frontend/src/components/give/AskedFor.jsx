import { Link } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleItem } from '@/components/ui/toggle-group';
import { useMatches } from '@/hooks/useMatches';
import { cn } from '@/lib/utils';
import { LIST_REQUEST, listAsked, nameTown } from '@/utils/asked';
import { addWords, MAX_TEXT, takeWords } from '@/utils/offers';

// As high as the heading of the results, which takes its place
const TITLE = 'py-1.75 text-xl font-semibold [overflow-wrap:anywhere]';
const NOTE = 'text-sm text-muted-foreground';
const LIST = 'mt-4 flex flex-wrap gap-3';

/**
 * What people near the place need, next to the form or below it, before
 * anything was searched. Each button adds its words to the text, and takes them
 * out again. That searches nothing and sends nothing. Without a place it only
 * says that one is needed, and without an answer there is nothing at all. When
 * nobody there needs anything, a link leads to all campaigns.
 *
 * `text` and `added` come from useOffer, and `onChange` gets both.
 */
function AskedFor({ place, text, added, onChange }) {
  const { matches, error } = useMatches(
    place && { ...LIST_REQUEST, lng: place.lng, lat: place.lat },
  );
  if (error) return null;
  if (!place) {
    return (
      <section aria-labelledby="asked-for-title">
        <h2 id="asked-for-title" className={TITLE}>What people near you need</h2>
        <p className={NOTE}>Choose where you are to see it here.</p>
      </section>
    );
  }

  const asked = matches && listAsked(matches);
  const rows = asked && [...asked.goods, ...asked.others].map(({ label, words }) => {
    const isAdded = added.some((one) => one.words.toLowerCase() === words.toLowerCase());
    const next = isAdded ? takeWords({ text, added }, words) : addWords({ text, added }, words);
    return { label, isAdded, next, hasRoom: isAdded || next.text.length <= MAX_TEXT };
  });
  const isFull = rows?.some(({ hasRoom }) => !hasRoom);

  if (rows?.length === 0) {
    return (
      <section aria-labelledby="asked-for-title">
        <h2 id="asked-for-title" className={TITLE}>
          Nobody near {nameTown(place)} is asking for anything right now
        </h2>
        <p className={NOTE}>
          You can still{' '}
          <Link
            to="/campaigns"
            // On phones, as high as a finger needs
            className="text-foreground underline underline-offset-4 hover:decoration-2 max-md:py-3"
          >
            look through all campaigns
          </Link>
          .
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="asked-for-title">
      <h2 id="asked-for-title" className={TITLE}>
        People near {nameTown(place)} are asking for
      </h2>
      {/* Its place is kept while there is nothing to tap yet */}
      <p className={cn(NOTE, !rows && 'invisible')}>Tap what you have to add it.</p>
      {rows ? (
        <ul className={LIST}>
          {rows.map(({ label, isAdded, next, hasRoom }) => {
            const Icon = isAdded ? Check : Plus;
            return (
              <li key={label} className="flex max-w-full">
                <ToggleItem
                  className="h-12 max-w-full bg-card px-4 text-base disabled:pointer-events-none disabled:text-muted-foreground [&_svg]:size-4.5"
                  pressed={isAdded}
                  disabled={!hasRoom}
                  onPressedChange={() => onChange(next)}
                >
                  <Icon strokeWidth={2.5} aria-hidden="true" />
                  {/* Only the look is cut off, screen readers get all of it. What
                      only they get is cut off too, or the page would be wider */}
                  <span className="relative truncate">
                    {label}
                    <span className="sr-only"> in your text</span>
                  </span>
                </ToggleItem>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className={cn(LIST, 'appears-late')} aria-busy="true">
          {['w-40', 'w-28', 'w-36', 'w-24', 'w-44', 'w-32'].map((width) => (
            <li key={width} aria-hidden="true">
              <Skeleton className={cn('h-12 rounded-lg', width)} />
            </li>
          ))}
        </ul>
      )}
      {asked?.goods.length === 0 && (
        <p className={cn(NOTE, 'mt-4')}>No goods are needed here right now.</p>
      )}
      <p role="status" className={isFull ? cn(NOTE, 'mt-4') : 'sr-only'}>
        {isFull && 'Your text is full. Make it shorter to add more.'}
      </p>
    </section>
  );
}

export { AskedFor };
