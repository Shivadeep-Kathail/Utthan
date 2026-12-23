import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/** A filter from the URL, or '' when it isn't one of the options. */
export const readOption = (params, name, options) => {
  const value = params.get(name) ?? '';
  return options.some((option) => option.value === value) ? value : '';
};

/** The page number from the URL, or 1 when it isn't a whole number from 1. */
export const readPage = (params) => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 0 ? page : 1;
};

/**
 * The filters and page number of a list, kept in the URL. They survive a
 * reload, and a link can choose them.
 *
 * Returns [params, update]. `update({ type: 'fundraising' })` changes only the
 * filters it is given, and '' removes one. Anything other than a page change
 * goes back to page 1. The page stays scrolled where it is.
 */
export function useUrlFilters() {
  const [params, setParams] = useSearchParams();

  // `update` may be called later, by a timer. It then has to start from the
  // filters of that moment, not from the ones it was made with.
  const latest = useRef(params);
  useEffect(() => { latest.current = params; }, [params]);

  const update = useCallback((changes) => {
    const next = new URLSearchParams(latest.current);
    Object.entries({ page: '', ...changes }).forEach(([name, value]) => {
      if (value) next.set(name, value);
      else next.delete(name);
    });
    latest.current = next;
    setParams(next, { replace: true, preventScrollReset: true });
  }, [setParams]);

  return [params, update];
}
