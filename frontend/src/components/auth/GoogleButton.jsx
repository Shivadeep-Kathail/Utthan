import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { loadGoogleButton, onGoogleLogin } from '@/lib/google';
import { isDarkTheme, watchTheme } from '@/utils/theme';

/**
 * The button that Google draws, as wide as the form around it.
 * `onLogin(credential)` is called when somebody has chosen their account. It
 * must stay the same function between renders.
 */
function GoogleButton({ clientId, onLogin }) {
  const element = useRef(null);
  const [draw, setDraw] = useState(null);
  const [problem, setProblem] = useState(null);
  const [width, setWidth] = useState(0);
  const isDark = useSyncExternalStore(watchTheme, isDarkTheme);

  useEffect(() => onGoogleLogin(onLogin), [onLogin]);

  useEffect(() => {
    let ignore = false;
    loadGoogleButton(clientId)
      .then((result) => {
        if (!ignore) setDraw(() => result);
      })
      .catch((err) => {
        if (!ignore) setProblem(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [clientId]);

  // Google needs the width as a number, so follow it when the phone is turned
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setWidth(contentRect.width),
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (draw && width > 0) draw(element.current, { width, isDark });
  }, [draw, width, isDark]);

  return (
    <>
      <div ref={element} className="google-login-button" hidden={!!problem} />
      {problem && <p>{problem}</p>}
    </>
  );
}

export { GoogleButton };
