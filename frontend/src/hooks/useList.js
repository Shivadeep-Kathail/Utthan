import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A list that somebody can see on their dashboard, such as their campaigns.
 *
 *   list       null until it is loaded
 *   error      why it couldn't be loaded, or null. Only when there is no list:
 *              an older one is still useful
 *   isLoading
 *   reload     load it again. What is on the screen stays until then
 *   change     (list) => list, to show what the server has just confirmed
 *
 * `load` resolves to the list, and must stay the same function between
 * renders. It is called whenever `isAsked` becomes true.
 */
export function useList(load, isAsked = true) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(isAsked);
  const lastRequest = useRef(0);

  const reload = useCallback(async () => {
    lastRequest.current += 1;
    const number = lastRequest.current;
    // Otherwise it was overtaken by something newer
    const isLatest = () => number === lastRequest.current;
    setIsLoading(true);
    try {
      const loaded = await load();
      if (!isLatest()) return;
      setList(loaded);
      setError(null);
    } catch (err) {
      if (isLatest()) setError(err);
    }
    if (isLatest()) setIsLoading(false);
  }, [load]);

  useEffect(() => {
    if (isAsked) reload();
  }, [isAsked, reload]);

  const change = (update) => {
    lastRequest.current += 1; // an answer on its way may not know it yet
    setIsLoading(false);
    setList(update);
  };

  return { list, error: list ? null : error, isLoading, reload, change };
}
