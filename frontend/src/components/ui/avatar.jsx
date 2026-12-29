import { UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getInitials } from '@/utils/initials';

/**
 * Somebody's initials in a circle, or a person when their name has no letters.
 * Always neutral: a colour for each person would look like a status.
 *
 * Screen readers skip it, so the name has to be next to it. `className` can
 * change its size or its fill.
 */
function Avatar({ name, className }) {
  const initials = getInitials(name);

  return (
    <span
      data-slot="avatar"
      aria-hidden="true"
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-input bg-accent text-sm font-semibold whitespace-nowrap text-accent-foreground',
        className,
      )}
    >
      {initials
        // Letters with their own marks, as in Hindi, are wider
        ? <span className={cn(initials.length > 2 && 'text-[0.8em]')}>{initials}</span>
        : <UserRound className="size-1/2" />}
    </span>
  );
}

export { Avatar };
