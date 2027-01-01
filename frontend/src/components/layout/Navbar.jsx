import { useSyncExternalStore } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { AccountMenu } from '@/components/layout/AccountMenu';
import { Logo } from '@/components/layout/Logo';
import { MenuDrawer } from '@/components/layout/MenuDrawer';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { ThemeButton } from '@/components/layout/ThemeButton';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

const LINKS = [
  { to: '/campaigns', label: 'Campaigns' },
  { to: '/give', label: 'What can you give?' },
  { to: '/create-campaign', label: 'Start a campaign' },
];

const watchScroll = (callback) => {
  window.addEventListener('scroll', callback, { passive: true });
  return () => window.removeEventListener('scroll', callback);
};
const isScrolled = () => window.scrollY > 0;

/**
 * The header of every page. It stays in place, always as high, and gets a line
 * below it as soon as the page is scrolled. Below 900px its links are in a
 * drawer, and with a larger text size in the browser's settings already before.
 */
function Navbar() {
  const { isAuthenticated, isLoading } = useAuth();
  const hasLine = useSyncExternalStore(watchScroll, isScrolled);

  return (
    <header
      className={cn(
        'sticky top-0 z-50 bg-background [view-transition-name:site-header] print:hidden',
        'after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:transition-opacity after:duration-150',
        !hasLine && 'after:opacity-0',
      )}
    >
      <div className="page-width flex h-16 items-center gap-[8px]">
        <Link to="/" className="mr-auto flex rounded-sm min-[56.25rem]:mr-6">
          <Logo className="text-2xl" />
        </Link>

        <nav aria-label="Main navigation" className="mr-auto hidden min-[56.25rem]:block">
          <ul className="flex gap-1">
            {LINKS.map(({ to, label }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      'relative flex h-11 items-center rounded-lg px-3 text-sm font-semibold transition-colors hover:text-foreground',
                      isActive
                        ? 'after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:rounded-full after:bg-foreground'
                        : 'text-muted-foreground',
                    )
                  }
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {isAuthenticated && <NotificationBell />}
        <div className="hidden items-center gap-2 min-[56.25rem]:flex">
          {isAuthenticated ? <AccountMenu /> : <ThemeButton />}
          {!isAuthenticated && !isLoading && (
            <>
              <Link to="/login" className={buttonVariants({ variant: 'ghost', className: 'text-sm' })}>
                Log in
              </Link>
              <Link to="/signup" className={buttonVariants({ variant: 'outline', className: 'text-sm' })}>
                Sign up
              </Link>
            </>
          )}
        </div>
        <div className="min-[56.25rem]:hidden">
          <MenuDrawer links={LINKS} />
        </div>
      </div>
    </header>
  );
}

export { Navbar };
