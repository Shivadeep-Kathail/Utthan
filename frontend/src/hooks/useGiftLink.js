import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

/**
 * For a link that opens a campaign with a gift already filled in, see
 * utils/give.js. When the page's address has the parameter `name`, `onArrive`
 * gets all parameters, once. Not while this visitor can't give.
 */
export function useGiftLink(name, canGive, onArrive) {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const link = searchParams.has(name) ? `?${searchParams.getAll(name).join('&')}` : '';
  const [filledIn, setFilledIn] = useState('');

  useEffect(() => {
    if (!link) return;
    if (canGive && link !== filledIn) {
      setFilledIn(link);
      onArrive(searchParams);
    }
    // Used up, so that a reload or Back doesn't fill it in again. It stays for
    // visitors who still have to log in
    if (!isAuthenticated) return;
    const others = new URLSearchParams(searchParams);
    others.delete(name);
    setSearchParams(others, { replace: true, preventScrollReset: true });
  }, [name, link, filledIn, canGive, isAuthenticated, onArrive, searchParams, setSearchParams]);
}

/** Goes to the heading of the need, which is a ref. */
export const goTo = (heading) => {
  heading.current.scrollIntoView();
  heading.current.focus({ preventScroll: true });
};
