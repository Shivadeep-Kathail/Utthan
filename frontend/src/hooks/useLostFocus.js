import { useEffect, useRef } from 'react';

/**
 * Moves the focus to `box`, a ref, when the button that had it goes. Otherwise
 * the next Tab would start at the top of the page. `isGone` says whether it
 * has gone. Does nothing while `box` is empty, or when the button was never
 * there.
 */
export function useLostFocus(box, isGone) {
  const wasGone = useRef(isGone);
  useEffect(() => {
    const goesNow = isGone && !wasGone.current;
    wasGone.current = isGone;
    const hasFocus = document.activeElement && document.activeElement !== document.body;
    if (!goesNow || hasFocus || !box.current?.textContent) return;
    box.current.focus({ preventScroll: true });
  }, [box, isGone]);
}
