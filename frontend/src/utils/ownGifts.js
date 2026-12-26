/**
 * Tells every open track of a campaign which gifts are the visitor's own, so
 * "₹500 just arrived" is never said about them (see useLiveNote). Also in the
 * other tabs of this browser. Nothing is sent to the server or kept.
 *
 * A message is { gift, type, amounts }:
 *
 *   started    something is being given there, so wait with what you say
 *   confirmed  the server has it. These amounts are the visitor's own
 *   ended      the totals on the page include it, or nothing came of it
 */
const listeners = new Set();
const tellHere = (message) => listeners.forEach((listener) => listener(message));

const otherTabs = 'BroadcastChannel' in window ? new BroadcastChannel('own-gifts') : null;
otherTabs?.addEventListener('message', ({ data }) => tellHere(data));

const tell = (message) => {
  tellHere(message);
  otherTabs?.postMessage(message);
};

/**
 * Something is about to be given. `amounts` has the amount for each track, by
 * the name that getTrackName gives it.
 */
export function startOwnGift(amounts) {
  const gift = `${Date.now()}-${Math.random()}`;
  const say = (type) => tell({ gift, type, amounts });
  const end = () => {
    window.removeEventListener('pagehide', end);
    say('ended');
  };
  say('started');
  // Otherwise other tabs would wait for ever when this one is closed
  window.addEventListener('pagehide', end);
  return { confirm: () => say('confirmed'), end };
}

/** Returns a function that stops listening. */
export function listenToOwnGifts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One line of stitches on the whole site: a need, or one item of goods. */
export const getTrackName = (campaign, need, item = '') =>
  `${campaign._id}/${need}/${item}`;
