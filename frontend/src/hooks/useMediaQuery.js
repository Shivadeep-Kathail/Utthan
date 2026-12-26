import { useCallback, useSyncExternalStore } from 'react';

/** Whether the screen matches, such as '(min-width: 60rem)'. */
export function useMediaQuery(query) {
  const watch = useCallback((callback) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}

/**
 * Room for the filters next to each other, and for a list with a map. Only for
 * what is another component on phones. Everything else is done with classes.
 *
 * 60rem are 960px, or more with a larger text size in the browser's settings.
 */
export const WIDE = '(min-width: 60rem)';

/**
 * Whether there is a mouse to point with. After a tap, browsers act as if one
 * was still at that place, also when the page scrolls something else there.
 */
export const CAN_HOVER = '(hover: hover)';
