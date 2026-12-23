import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Like useNavigate, but does nothing once the page was left. For requests: a
 * late answer must not take people away from what they went on to do.
 */
export function useNavigateWhileOpen() {
  const navigate = useNavigate();
  const isOpen = useRef(false);

  useEffect(() => {
    isOpen.current = true;
    return () => { isOpen.current = false; };
  }, []);

  return useCallback(
    async (...target) => {
      if (isOpen.current) await navigate(...target);
    },
    [navigate],
  );
}
