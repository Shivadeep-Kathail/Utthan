import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { listenToOwnGifts } from '@/utils/ownGifts';

const NOTE_MS = 4000;

/**
 * What other people just gave, for the note next to a line of stitches: an
 * amount, or 0. It goes after four seconds, and what comes meanwhile is added.
 *
 * - name:   of the track, see getTrackName
 * - total:  everything that was given or promised, by everybody
 * - start:  changes when `total` may have grown while nobody was listening,
 *           for example after a new connection. That isn't news
 *
 * The visitor's own gifts are left out: nothing is said while one is on its
 * way, and then its amount is taken off. When a total goes down, nothing is
 * said either.
 */
export function useLiveNote({ name, total, start }) {
  const [note, setNote] = useState(0);
  // `own` is what the visitor gave and what hasn't been taken off yet
  const book = useRef({ counted: total, start, own: 0, onTheirWay: new Set() });

  const count = useEffectEvent(() => {
    const { current } = book;
    if (current.start !== start) {
      Object.assign(current, { start, counted: total, own: 0 });
      return;
    }
    // Added up until the page can be seen, and until the own gift is known
    if (document.hidden || current.onTheirWay.size > 0) return;

    const arrived = total - current.counted;
    current.counted = total;
    if (arrived <= 0) return;
    const own = Math.min(arrived, current.own);
    current.own -= own;
    if (arrived > own) setNote((shown) => shown + arrived - own);
  });

  useEffect(() => { count(); }, [total, start]);

  useEffect(() => {
    const look = () => count();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(
    () =>
      listenToOwnGifts(({ gift, type, amounts }) => {
        if (!(name in amounts)) return;
        const { current } = book;
        if (type === 'started') current.onTheirWay.add(gift);
        if (type === 'confirmed') current.own += amounts[name];
        if (type === 'ended') {
          current.onTheirWay.delete(gift);
          count();
        }
      }),
    [name],
  );

  useEffect(() => {
    if (note === 0) return undefined;
    const timer = setTimeout(() => setNote(0), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  return note;
}
