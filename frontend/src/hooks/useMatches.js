import { useCallback, useEffect, useRef, useState } from 'react';
import { findMatches } from '@/api/offers.api';

// So that typing "25" doesn't search for 2 first
const PAUSE = 400;

/**
 * The campaigns for an offer, loaded again when it changes. `request` is null
 * as long as there is nothing to look for.
 *
 * While newer ones are on their way, `matches` are still the last ones.
 */
export function useMatches(request) {
  // As text, because the object is a new one every time
  const wanted = request && JSON.stringify(request);
  const [answer, setAnswer] = useState({}); // to what was wanted: data or error
  const [attempt, setAttempt] = useState(0);
  const isFirst = useRef(true);

  useEffect(() => {
    if (!wanted) {
      isFirst.current = true;
      setAnswer({});
      return undefined;
    }
    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await findMatches(JSON.parse(wanted));
        if (!ignore) setAnswer({ wanted, data });
      } catch (error) {
        if (!ignore) setAnswer({ wanted, error });
      }
      isFirst.current = false;
    }, isFirst.current ? 0 : PAUSE);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [wanted, attempt]);

  const retry = useCallback(() => {
    isFirst.current = true;
    setAnswer({});
    setAttempt((number) => number + 1);
  }, []);

  const isLoading = wanted !== null && answer.wanted !== wanted;
  return { matches: answer.data, error: isLoading ? null : answer.error, isLoading, retry };
}
