import { EllipsisVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuTrigger } from '@/components/ui/menu';

/**
 * What else can be done, behind three dots, on both admin pages. It looks like
 * the account menu in the header, but leaves the page as it is. `label` is the
 * name of the button, `align` the side of it where the menu begins, `children`
 * are <MenuItem>s, and the rest is for the button.
 */
function DotsMenu({ label, align = 'end', children, ...props }) {
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} />}
        {...props}
      >
        <EllipsisVertical className="size-5" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align={align} className="account-menu max-w-[min(18rem,var(--available-width))]">
        {children}
      </MenuContent>
    </Menu>
  );
}

export { DotsMenu };
