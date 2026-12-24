import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { Menu, X, Sun, Moon, LogOut } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { useAuth } from '@/context/AuthContext';
import { isDarkTheme, setDarkTheme } from '@/utils/theme';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/campaigns', label: 'Discover' },
  { to: '/give', label: 'Give' },
];

/**
 * Responsive navbar with auth-conditional rendering.
 *
 * Logged out: NAV_LINKS + Login/Signup
 * Logged in:  NAV_LINKS + Dashboard + Profile + bell + user greeting + Logout
 * Admin/Mod:  Also shows Admin link
 */
function Navbar() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  // The visit of a page on which the menu was opened. Going anywhere else, also
  // with the browser's Back button, closes it.
  const { key: visit } = useLocation();
  const [menuVisit, setMenuVisit] = useState(null);
  if (menuVisit !== null && menuVisit !== visit) setMenuVisit(null);
  const mobileMenuOpen = menuVisit !== null;
  const [isDark, setIsDark] = useState(isDarkTheme);

  const toggleTheme = () => {
    setDarkTheme(!isDark);
    setIsDark(!isDark);
  };

  const closeMobileMenu = () => setMenuVisit(null);

  const handleLogout = async () => {
    closeMobileMenu();
    try {
      await logout();
    } catch (err) {
      toast.error(`You are still logged in. ${err.message}`);
    }
  };

  const isAdmin = user?.role === 'admin' || user?.role === 'moderator';

  // Build navigation links based on auth state
  const authedNavLinks = [
    ...NAV_LINKS,
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/profile', label: 'Profile' },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin' }] : []),
  ];

  const navLinks = isAuthenticated ? authedNavLinks : NAV_LINKS;

  return (
    <header className="sticky top-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/60">
      <nav
        className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8"
        aria-label="Main navigation"
      >
        {/* Wordmark */}
        <Link
          to="/"
          onClick={closeMobileMenu}
          className="flex items-center gap-2 text-xl font-bold tracking-tight text-primary transition-colors hover:text-primary/80"
        >
          <span className="text-2xl" aria-hidden="true">✦</span>
          Utthan
        </Link>

        {/* Desktop nav links */}
        <div className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </div>

        {/* Desktop right section */}
        <div className="hidden min-w-0 items-center gap-2 md:flex">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          {!isLoading && isAuthenticated ? (
            <>
              <NotificationBell />
              {/* A tablet has no room for it next to all the links */}
              <span className="hidden max-w-32 truncate text-sm text-muted-foreground lg:inline">
                {user?.name?.split(' ')[0]}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="gap-1.5 text-muted-foreground"
              >
                <LogOut className="size-3.5" />
                Log out
              </Button>
            </>
          ) : !isLoading ? (
            <>
              <Link
                to="/login"
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}
              >
                Sign up
              </Link>
            </>
          ) : null}
        </div>

        {/* Mobile right section */}
        <div className="flex items-center gap-2 md:hidden">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          {!isLoading && isAuthenticated && <NotificationBell onClick={closeMobileMenu} />}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMenuVisit(mobileMenuOpen ? null : visit)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <X className="size-5" />
            ) : (
              <Menu className="size-5" />
            )}
          </Button>
        </div>
      </nav>

      {/* Mobile dropdown menu */}
      {mobileMenuOpen && (
        <div className="border-t border-border/50 bg-background/95 backdrop-blur-md md:hidden">
          <div className="mx-auto max-w-7xl space-y-1 px-4 pb-4 pt-2">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={closeMobileMenu}
                className={({ isActive }) =>
                  cn(
                    'block rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}

            <div className="mt-3 flex flex-col gap-2 border-t border-border/50 pt-3">
              {!isLoading && isAuthenticated ? (
                <>
                  <span className="px-3 text-sm text-muted-foreground">
                    Signed in as <span className="font-medium text-foreground">{user?.name}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleLogout}
                    className="w-full justify-start gap-1.5 text-muted-foreground"
                  >
                    <LogOut className="size-3.5" />
                    Log out
                  </Button>
                </>
              ) : !isLoading ? (
                <>
                  <Link
                    to="/login"
                    onClick={closeMobileMenu}
                    className={cn(
                      buttonVariants({ variant: 'ghost', size: 'sm' }),
                      'w-full justify-center',
                    )}
                  >
                    Log in
                  </Link>
                  <Link
                    to="/signup"
                    onClick={closeMobileMenu}
                    className={cn(
                      buttonVariants({ variant: 'default', size: 'sm' }),
                      'w-full justify-center',
                    )}
                  >
                    Sign up
                  </Link>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export { Navbar };
