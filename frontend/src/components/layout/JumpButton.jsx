import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/**
 * Leads to a part further down, where the page is one long column. It stays at
 * the bottom of the screen, and isn't there while `section`, a ref, is on it.
 * Its place is always kept, so nothing moves. The focus goes to `target`, a ref.
 *
 * The bar is as wide as the screen on phones. Say in `className` from which
 * width on it is hidden.
 */
function JumpButton({ section, target, className, children }) {
  const [isNeeded, setIsNeeded] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      setIsNeeded(!entries.at(-1).isIntersecting);
    });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [section]);

  const handleClick = () => {
    target.current.scrollIntoView();
    target.current.focus({ preventScroll: true });
  };

  return (
    <div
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
