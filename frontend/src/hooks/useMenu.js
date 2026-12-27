import { useState } from 'react';
import { useLocation, useNavigation } from 'react-router-dom';

/**
 * A menu with links. Going to another page closes it, also with the browser's
 * Back button. The focus then goes to that page and not back to the menu's
 * button, see useHeadingFocus.
 *
 * It stays open when it was opened while that page was still loading, right
 * after logging in for example. Nobody chose to leave the menu then.
 *
 *   isOpen, setIsOpen
 *   finalFocus          for the menu, see Popover and Drawer
 */
export function useMenu() {
  const { key: visit } = useLocation();
  const { location: next } = useNavigation(); // the page that is loading
  const [menu, setMenu] = useState({ visit, isOpen: false, wasLeft: false });
  // `visit` is another one for every page somebody goes to
  if (menu.visit !== visit) {
    const staysOpen = menu.isOpen && menu.next === visit;
    setMenu({ visit, isOpen: staysOpen, wasLeft: menu.isOpen && !staysOpen });
  }

  return {
    isOpen: menu.isOpen,
    setIsOpen: (isOpen) => setMenu({ visit, next: next?.key, isOpen, wasLeft: false }),
    finalFocus: !menu.wasLeft,
  };
}
