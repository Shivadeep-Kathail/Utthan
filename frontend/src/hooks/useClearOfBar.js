import { useEffect } from 'react';

const GAP = 8; // px, for the focus outline

/** What people see of a field. The one for a photo is hidden in its box. */
const getSeen = (field) => (field.type === 'file' ? field.closest('label') : field);

/**
 * For a bar that sticks to the bottom of the screen: what has the focus in its
 * form is never behind it. `bar` is its ref, `isSticky` says if it sticks now.
 *
 * The browser gets to know the height of the bar, so it keeps the line that
 * somebody types on above it. The rest is done here, because the bar can also
 * come over a field that already has the focus, for example when it appears.
 */
export function useClearOfBar(bar, isSticky) {
  useEffect(() => {
    if (!isSticky) return undefined;
    const form = bar.current.closest('form');
    const page = document.documentElement;
    let isPressing = false;

    const makeRoom = () => {
      if (!bar.current) return; // the page is closing, for example after saving
      page.style.scrollPaddingBottom = `${bar.current.offsetHeight + GAP}px`;
      const field = document.activeElement;
      if (isPressing || !form.contains(field) || bar.current.contains(field)) return;

      const { top, bottom } = getSeen(field).getBoundingClientRect();
      const covered = bottom + GAP - bar.current.getBoundingClientRect().top;
      // A field that is higher than the screen doesn't go behind the header
      const room = top - GAP - document.querySelector('header').offsetHeight;
      const distance = Math.min(covered, room);
      if (distance > 0) window.scrollBy(0, distance);
    };

    // Nothing moves away from under a finger or the mouse. After it the browser
    // still has to say what was clicked
    const press = () => { isPressing = true; };
    const release = () => {
      isPressing = false;
      requestAnimationFrame(() => { if (bar.current) makeRoom(); });
    };

    const observer = new ResizeObserver(makeRoom); // also calls it at once
    observer.observe(bar.current);
    form.addEventListener('focusin', makeRoom);
    form.addEventListener('input', makeRoom); // the description grows
    window.addEventListener('resize', makeRoom); // also for the keyboard of a phone
    form.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    return () => {
      page.style.scrollPaddingBottom = '';
      observer.disconnect();
      form.removeEventListener('focusin', makeRoom);
      form.removeEventListener('input', makeRoom);
      window.removeEventListener('resize', makeRoom);
      form.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [bar, isSticky]);
}
