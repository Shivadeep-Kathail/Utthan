import { useCallback, useEffect, useMemo, useState } from 'react';
import { createLiveConnection } from '@/api/live';
import { useAuth } from '@/context/AuthContext';
import { LiveContext } from '@/context/live';

/**
 * Keeps one live connection for the whole site: for everyone who is logged in,
 * and for visitors from the first campaign page they open.
 *
 * Without it (an old network, or the server is down) nothing breaks. The
 * numbers then only change when a page is loaded again.
 */
function LiveProvider({ children }) {
  const { user, isLoading } = useAuth();
  const [isWanted, setIsWanted] = useState(false);
  const [connection, setConnection] = useState(null);
  const isNeeded = !isLoading && (user !== null || isWanted);

  // The server looks at the login once, when the connection opens. So there is
  // a new one after logging in or out, and after changing the password, which
  // also gives a new `user`.
  useEffect(() => {
    if (!isNeeded) return undefined;
    let ignore = false;
    createLiveConnection()
      .then((created) => { if (!ignore) setConnection(created); })
      .catch(() => {}); // could not be downloaded
    return () => {
      ignore = true;
      setConnection(null);
    };
  }, [isNeeded, user]);

  // The effects of the pages run before this one, so they are already
  // listening when the first message comes
  useEffect(() => {
    if (!connection) return undefined;
    let timer;
    connection.on('disconnect', (reason) => {
      // It reconnects by itself, except when the server ended it because a
      // login ended. Wait until the browser has the new cookie.
      if (reason !== 'io server disconnect') return;
      timer = setTimeout(() => connection.connect(), 1000 + Math.random() * 2000);
    });
    connection.connect();
    return () => {
      clearTimeout(timer);
      connection.disconnect();
    };
  }, [connection]);

  const openConnection = useCallback(() => setIsWanted(true), []);
  const value = useMemo(
    () => ({ connection, openConnection }),
    [connection, openConnection],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export { LiveProvider };
