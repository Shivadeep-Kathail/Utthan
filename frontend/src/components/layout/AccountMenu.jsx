import { ChevronDown } from 'lucide-react';
import { AccountLinks } from '@/components/layout/AccountLinks';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { useMenu } from '@/hooks/useMenu';

/** The menu under your first name, on desktop. */
function AccountMenu() {
  const { user } = useAuth();
  const { isOpen, setIsOpen, finalFocus } = useMenu();

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" className="max-w-44 px-3 [&>span]:min-w-0" />}
      >
        <span className="sr-only">Account of</span>
        <span className="truncate">{user.name.split(' ')[0]}</span>
        <ChevronDown aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Account"
        className="w-72 p-2 text-base"
        finalFocus={finalFocus}
      >
        <AccountLinks onClose={() => setIsOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

export { AccountMenu };
