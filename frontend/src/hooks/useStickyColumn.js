import { useEffect, useRef } from 'react';

/**
 * For a column that stays on the screen next to a longer one. Give it the ref
 * and STICKY_COLUMN. When it is higher than the screen, it scrolls until its
 * end is there, and stays then.
 */
export function useStickyColumn() {
  const column = useRef(null);

  useEffect(() => {
    const observer = new ResizeObserver(([{ target }]) => {
      target.style.setProperty('--column-height', `${target.offsetHeight}px`);
    });
    observer.observe(column.current);
    return () => observer.disconnect();
  }, []);

  return column;
}

/** From 960px on. 1rem from the header, or from the end of the screen. */
export const STICKY_COLUMN =
  'min-[60rem]:sticky min-[60rem]:top-[min(5rem,calc(100dvh-var(--column-height,0px)-1rem))]';
