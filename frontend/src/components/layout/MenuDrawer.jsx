import { Link } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { AccountLinks } from '@/components/layout/AccountLinks';
import { MenuLink } from '@/components/layout/MenuItem';
import { ThemeButton } from '@/components/layout/ThemeButton';
import { Button, buttonVariants } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerTrigger } from '@/components/ui/drawer';
import { useAuth } from '@/context/AuthContext';
import { useMenu } from '@/hooks/useMenu';

/** Everything of the header, on phones and tablets. */
function MenuDrawer({ links }) {
  const { isAuthenticated, isLoading } = useAuth();
  const { isOpen, setIsOpen, finalFocus } = useMenu();

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen}>
      <DrawerTrigger
        // 44px also with larger text, see NotificationBell
        render={<Button variant="ghost" size="icon" className="size-[44px]" aria-label="Open menu" />}
      >
        <Menu className="size-5" aria-hidden="true" />
      </DrawerTrigger>
      <DrawerContent title="Menu" finalFocus={finalFocus}>
        <nav aria-label="Menu">
          <ul>
            {links.map(({ to, label }) => (
              <li key={to}><MenuLink to={to}>{label}</MenuLink></li>
            ))}
          </ul>
          <div className="mt-2 border-t border-border pt-2">
            {isAuthenticated ? (
              <AccountLinks onClose={() => setIsOpen(false)} />
            ) : (
              <ThemeButton isInMenu />
            )}
            {!isAuthenticated && !isLoading && (
              <div className="mt-3 grid grid-cols-2 gap-3 max-[20rem]:grid-cols-1">
                <Link to="/login" className={buttonVariants({ variant: 'outline' })}>Log in</Link>
                <Link to="/signup" className={buttonVariants({ variant: 'outline' })}>Sign up</Link>
              </div>
            )}
          </div>
        </nav>
      </DrawerContent>
    </Drawer>
  );
}

export { MenuDrawer };
