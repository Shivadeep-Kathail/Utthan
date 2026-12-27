import { useEffect, useRef } from 'react';

/**
 * Moves the focus to `box`, a ref, when the button that had it goes. Otherwise
 * the next Tab would start at the top of the page, or of the dialog, which
 * takes the focus that is lost in it. `isGone` says whether it has gone. Does
 * nothing while `box` is empty, or when the button was never there.
 */
export function useLostFocus(box, isGone) {
  const wasGone = useRef(isGone);
  useEffect(() => {
    const goesNow = isGone && !wasGone.current;
    wasGone.current = isGone;
    if (!goesNow || !box.current?.textContent) return;

    const focus = () => box.current?.focus({ preventScroll: true });
    const now = document.activeElement;
    if (!now || now === document.body) focus();
    // A dialog does it once more on the next frame, so this has to come after
    const isAtDialog = now?.getAttribute('role') === 'dialog' && now.contains(box.current);
    if (isAtDialog) requestAnimationFrame(focus);
  }, [box, isGone]);
}
