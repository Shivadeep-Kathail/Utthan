import { useEffect, useRef, useState } from 'react';
import { useHeld } from '@/hooks/useHeld';
import { wait, waitForStitches } from '@/utils/motion';
import { startOwnGift } from '@/utils/ownGifts';

/** How long a button says "Done". */
const DONE_MS = 1500;

/**
 * What is the same for every gift, whether it is money, goods or a place:
 *
 *   start → the server confirms → confirm → thank → the stitches fill, and
 *        └→ stop, when nothing came of it            then `thanks` is shown
 *
 * From `start` on, nothing changes under the gift: the need shows `campaign`
 * as it was then. `thank` shows the new totals and the gift together.
 *
 *   campaign   what this need shows now
 *   box        the ref of the element around its stitches
 *   state      'idle', 'sending' or 'done', for the button
 *   thanks     the thank-you text, or ''. It stays until forgetThanks
 *   start      with the amounts that are given, see startOwnGift
 *   confirm    the server has it. Resolves when the new totals are loaded
 *   thank      with the text, or '' for none. Resolves when the button is idle
 *   stop       also for a payment that may still be confirmed, with
 *              { isPaid: true }
 *
 * `refresh` loads the campaign again quietly. `holdStatus` keeps its status on
 * the page, so a gift that completes it is seen first, and returns a function
 * that lets it go.
 */
export function useGift({ campaign, refresh, holdStatus }) {
  const box = useRef(null);
  const current = useRef(null); // { own, release } while something is given
  const [state, setState] = useState('idle');
  const [isHeld, setIsHeld] = useState(false);
  const [filling, setFilling] = useState(null); // the text to show after it
  const [thanks, setThanks] = useState('');

  useEffect(() => {
    if (filling === null) return undefined;
    let isCurrent = true;
    waitForStitches(box.current).then(() => {
      if (!isCurrent) return;
      setFilling(null);
      setThanks(filling);
      current.current.release();
    });
    return () => { isCurrent = false; };
  }, [filling]);

  const start = (amounts) => {
    current.current = { own: startOwnGift(amounts), release: holdStatus() };
    setThanks('');
    setIsHeld(true);
    setState('sending');
  };

  const confirm = () => {
    current.current.own.confirm();
    return refresh();
  };

  const thank = async (text) => {
    current.current.own.end();
    setIsHeld(false);
    setFilling(text);
    setState('done');
    await wait(DONE_MS);
    setState('idle');
  };

  const stop = async ({ isPaid = false } = {}) => {
    const { own, release } = current.current;
    if (isPaid) own.confirm();
    release();
    setIsHeld(false);
    setState('idle');
    // Others may have been faster, or the campaign may have ended
    await refresh();
    own.end();
  };

  return {
    campaign: useHeld(campaign, isHeld), box, state, thanks,
    /** The stitches are still filling, so a need isn't "Complete" yet. */
    isFilling: filling !== null,
    forgetThanks: () => setThanks(''),
    start, confirm, thank, stop,
  };
}
