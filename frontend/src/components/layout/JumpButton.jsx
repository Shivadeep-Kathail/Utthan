import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/**
 * Leads to a part further down, where the page is one long column. It stays at
 * the bottom of the screen, and isn't there while `section`, a ref, is on it.
 * What is only behind the bar can't be seen, so that doesn't count. Its place is
 * always kept, so nothing moves. The focus goes to `target`, a ref.
 *
 * The bar is as wide as the screen on phones. Say in `className` from which
 * width on it is hidden.
 */
function JumpButton({ section, target, className, children }) {
  const [isNeeded, setIsNeeded] = useState(false);
  const bar = useRef(null);

  useEffect(() => {
    // Read once: when somebody leaves the page, the size of the bar can still
    // change after the ref is empty, and before the observers are stopped
    const part = section.current;
    let observer;
    // The bar is higher with larger text, and has no height where it is hidden
    const size = new ResizeObserver(([{ target: { offsetHeight } }]) => {
      observer?.disconnect();
      observer = new IntersectionObserver((entries) => {
        setIsNeeded(!entries.at(-1).isIntersecting);
      }, { rootMargin: `0px 0px -${offsetHeight}px 0px` });
      observer.observe(part);
    });
    size.observe(bar.current); // also calls it at once
    return () => {
      size.disconnect();
      observer?.disconnect();
    };
  }, [section]);

  const handleClick = () => {
    target.current.scrollIntoView();
    target.current.focus({ preventScroll: true });
  };

  return (
    <div
      ref={bar}
      className={cn(
        'sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background px-4 py-3',
        !isNeeded && 'invisible',
        className,
      )}
    >
      <Button size="lg" className="w-full" onClick={handleClick}>{children}</Button>
    </div>
  );
}

export { JumpButton };
