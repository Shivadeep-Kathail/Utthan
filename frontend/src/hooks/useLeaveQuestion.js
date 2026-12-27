import { useCallback, useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { setLogoutQuestion } from '@/utils/logoutQuestion';

/**
 * Asks before answers are lost, for a page with a form.
 *
 *   isAsking      ask before another page is opened, also with the browser's
 *                 Back button, and before logging out
 *   isUnfinished  let the browser ask before the page is loaded again or
 *                 closed. It uses its own words for that
 *
 * Returns { isOpen, leave, stay } for the dialog with the question.
 */
export function useLeaveQuestion({ isAsking, isUnfinished }) {
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) => {
        // They are logged out, so there is nothing to stay for
        const isOver = nextLocation.pathname === '/login' || nextLocation.state?.isLoggedOut;
        return isAsking && !isOver && currentLocation.pathname !== nextLocation.pathname;
      },
      [isAsking],
    ),
  );
  const [logout, setLogout] = useState(null); // { answer } while it is asked for that

  useEffect(() => {
    if (!isAsking) return undefined;
    return setLogoutQuestion(
      () => new Promise((resolve) => { setLogout({ answer: resolve }); }),
    );
  }, [isAsking]);

  useEffect(() => {
    if (!isUnfinished) return undefined;
    const ask = (event) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [isUnfinished]);

  const isBlocked = blocker.state === 'blocked';
  const answer = (mayLeave) => {
    if (isBlocked) (mayLeave ? blocker.proceed : blocker.reset)();
    logout?.answer(mayLeave);
    setLogout(null);
  };

  return {
    isOpen: isBlocked || logout !== null,
    leave: () => answer(true),
    stay: () => answer(false),
  };
}
