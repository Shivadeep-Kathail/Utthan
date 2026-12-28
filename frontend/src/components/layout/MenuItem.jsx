import { NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Rows of the account menu and of the menu on phones: links and buttons. */

/** The page you are on is strong, like a chosen option. */
function MenuLink({ icon: Icon, children, ...props }) {
  return (
    <NavLink
      className={({ isActive }) =>
        cn(
          'flex min-h-11 items-center gap-3 rounded-lg px-3 transition-colors hover:bg-accent active:bg-accent',
          isActive && 'bg-accent font-semibold',
        )
      }
      {...props}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      {children}
    </NavLink>
  );
}

function MenuButton({ icon: Icon, children, ...props }) {
  return (
    <Button
      variant="ghost"
      className="w-full justify-start border-0 px-3 text-left font-normal [&>span]:gap-3"
      {...props}
    >
      <Icon aria-hidden="true" />
      {children}
    </Button>
  );
}

export { MenuButton, MenuLink };
