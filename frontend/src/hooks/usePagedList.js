import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A list that comes page by page, for the admin pages.
 *
 *   found      { rows, total, totalPages, load } of the last answer, or null.
 *              It stays while another page is loading. `load` is the function
 *              that it came from
 *   isLoading
 *   error      why the last request failed, or null
 *   reload     load it again. What is on the screen stays until then. When
 *              another tab, page or filter was chosen meanwhile, it loads that
 *   change     (rows) => rows, to show what the server has just confirmed. Does
 *              nothing when the rows of another tab, page or filter are there
 *
 * `load` resolves to { rows, total, totalPages }, and must stay the same
 * function between renders: another one is loaded at once. `onPageChange` is
 * called when there are fewer pages than `page`.
 */
export function usePagedList(load, page, onPageChange) {
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const lastRequest = useRef(0);

  const request = useCallback(async () => {
    lastRequest.current += 1;
    const number = lastRequest.current;
    // Otherwise it was overtaken by something newer
    const isLatest = () => number === lastRequest.current;
    setIsLoading(true);
    try {
      const answer = await load();
      if (!isLatest()) return;
      if (page > 1 && page > answer.totalPages) {
        // The last row of this page has gone, or the number was typed
        onPageChange(Math.max(answer.totalPages, 1));
        return;
      }
      setFound({ ...answer, load });
      setError(null);
    } catch (err) {
      if (isLatest()) setError(err);
    }
    if (isLatest()) setIsLoading(false);
  }, [load, page, onPageChange]);

  // Somebody who has waited for an answer or a dialog still has the functions of
  // the tab they started in
  const newest = useRef(request);
  useEffect(() => {
    newest.current = request;
    request();
  }, [request]);
  const reload = useCallback(() => newest.current(), []);

  const change = (update) => {
    setFound((current) => (
      current && current.load === found?.load
        ? { ...current, rows: update(current.rows) }
        : current
    ));
  };

  return { found, error, isLoading, reload, change };
}
