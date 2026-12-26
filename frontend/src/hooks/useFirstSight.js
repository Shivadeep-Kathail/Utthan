import { useEffect, useRef, useState } from 'react';
import { prefersLessMotion } from '@/utils/motion';

// Until the page is reloaded or closed
const seen = new Set();

/**
 * Whether something has been on the screen during this visit, at least half of
 * it. `name` is the same wherever it is shown. Returns [ref, isSeen].
 *
 * It is always true without a name, when the browser can't tell, and for
 * people who want less motion.
 */
export function useFirstSight(name) {
  const box = useRef(null);
  const [isSeen, setIsSeen] = useState(
    () =>
      !name ||
      seen.has(name) ||
      !('IntersectionObserver' in window) ||
      prefersLessMotion(),
  );

  useEffect(() => {
    if (isSeen) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1).intersectionRatio < 0.5) return;
        seen.add(name);
        setIsSeen(true);
      },
      { threshold: 0.5 },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [name, isSeen]);

  return [box, isSeen];
}
