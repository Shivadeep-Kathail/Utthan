import { LONGEST_SEWING_MS } from '@/utils/stitches';

/** How long a button says "Done", see Button. */
export const DONE_MS = 1500;

/** The visitor asked their device for less motion. */
export const prefersLessMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Outlines a field for a moment, when something was written into it from
 * somewhere else. It looks like the focus outline, in the text colour.
 */
export function outlineBriefly(field) {
  if (prefersLessMotion()) return;
  const outline = { outline: '2px solid var(--foreground)', outlineOffset: '2px' };
  field.animate(
    [outline, { ...outline, offset: 0.75 }, { ...outline, outlineColor: 'transparent' }],
    600,
  );
}

/** How long a dialog needs to fade out, so that what is behind it can be seen. */
export const waitForDialog = () => wait(prefersLessMotion() ? 0 : 250);

/**
 * Wait until your own stitches inside `box` are filled. Call it right after
 * changing what is on the screen. In a tab in the background nothing moves, so
 * it never waits much longer than sewing can take.
 */
export async function waitForStitches(box) {
  if (!box || prefersLessMotion()) return;
  const isFilled = async () => {
    await new Promise((resolve) => { requestAnimationFrame(resolve); });
    await Promise.allSettled(
      box
        .getAnimations({ subtree: true })
        .filter(({ animationName }) => animationName === 'stitch-fill')
        .map(({ finished }) => finished),
    );
  };
  await Promise.race([isFilled(), wait(LONGEST_SEWING_MS + 200)]);
}
