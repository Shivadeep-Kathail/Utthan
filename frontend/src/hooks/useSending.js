import { useEffect, useRef, useState } from 'react';
import { DONE_MS } from '@/utils/motion';

/**
 * The state of a button that sends something, see Button. For gifts there is
 * useGift.
 *
 *   state   'idle', 'sending', or 'done' for a moment after the server has
 *           confirmed it
 *   send    calls a function that makes the request, and returns its answer.
 *           An error is passed on, and the button is idle again
 */
export function useSending() {
  const [state, setState] = useState('idle');
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = async (request) => {
    clearTimeout(timer.current);
    setState('sending');
    try {
      const answer = await request();
      setState('done');
      timer.current = setTimeout(() => setState('idle'), DONE_MS);
      return answer;
    } catch (err) {
      setState('idle');
      throw err;
    }
  };

  return { state, send };
}
