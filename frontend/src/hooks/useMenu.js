import { useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * A menu with links. Going to another page closes it, also with the browser's
 * Back button. The focus then goes to that page and not back to the menu's
 * button, see useHeadingFocus.
 *
 *   isOpen, setIsOpen
 *   finalFocus          for the menu, see Popover and Drawer
 */
export function useMenu() {
  const { key: visit } = useLocation();
  const [menu, setMenu] = useState({ visit, isOpen: false, wasLeft: false });
  // `visit` is another one for every page somebody goes to
  if (menu.visit !== visit) setMenu({ visit, isOpen: false, wasLeft: menu.isOpen });

  return {
    isOpen: menu.isOpen,
    setIsOpen: (isOpen) => setMenu({ visit, isOpen, wasLeft: false }),
    finalFocus: !menu.wasLeft,
  };
}
