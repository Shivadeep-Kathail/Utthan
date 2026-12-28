import { useEffect } from 'react';

const FIELDS = 'input, textarea, select, [contenteditable="true"]';
const LAYERS = '[role="dialog"], [role="menu"], [role="listbox"]';

/**
 * Single keys that do something on a page: { j: openNext, k: openPrevious }.
 *
 * They do nothing while somebody types, together with Ctrl, Alt or Cmd, or
 * while a dialog or menu is open, unless `box`, a ref, is inside of it. A key
 * that is held down counts once.
 */
export function useShortcuts(box, actions) {
  // The actions are other functions each time
  useEffect(() => {
    const press = (event) => {
      const act = actions[event.key?.toLowerCase()];
      if (!act || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(FIELDS)) return;
      const isCovered = [...document.querySelectorAll(LAYERS)]
        .some((layer) => !layer.contains(box.current));
      if (isCovered) return;
      event.preventDefault();
      act();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  });
}
