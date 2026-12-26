import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/**
 * Leads to what a campaign needs, on phones. It stays at the bottom of the
 * screen, and isn't there while `section`, a ref, is on it. Its place is
 * always kept, so nothing moves. The focus goes to `heading`, a ref.
 */
function HelpButton({ section, heading }) {
  const [isNeeded, setIsNeeded] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      setIsNeeded(!entries.at(-1).isIntersecting);
    });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [section]);

  const handleClick = () => {
    heading.current.scrollIntoView();
    heading.current.focus({ preventScroll: true });
  };

  return (
    <div
      className={cn(
        'sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background px-4 py-3 sm:-mx-6 sm:px-6 md:hidden',
        !isNeeded && 'invisible',
      )}
    >
      <Button size="lg" className="w-full" onClick={handleClick}>Ways to help</Button>
    </div>
  );
}

export { HelpButton };
