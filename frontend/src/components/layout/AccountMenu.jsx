import { ChevronDown } from 'lucide-react';
import { AccountLinks } from '@/components/layout/AccountLinks';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { useMenu } from '@/hooks/useMenu';

/**
 * The menu under your initials, on desktop. While it is open, the rest of the
 * page can't be used. Its colours are at .account-menu in index.css.
 */
function AccountMenu() {
  const { user } = useAuth();
  const { isOpen, setIsOpen, finalFocus } = useMenu();

  return (
    <Popover modal open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" className="px-2" />}
      >
        <span className="sr-only">Account of {user.name}</span>
        <Avatar
          name={user.name}
          // The button has the same fill then
          className="transition-colors group-hover/button:bg-background group-aria-expanded/button:bg-background"
        />
        <ChevronDown aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Account"
        className="account-menu w-72 touch-pinch-zoom p-2 text-base"
        coversPage
        finalFocus={finalFocus}
      >
        <AccountLinks onClose={() => setIsOpen(false)} />
        <PopoverClose>Close menu</PopoverClose>
      </PopoverContent>
    </Popover>
  );
}

export { AccountMenu };
