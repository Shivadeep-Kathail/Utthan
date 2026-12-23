import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getUnreadCount } from '@/api/notifications.api';
import { useAuth } from '@/context/AuthContext';
import { useLive } from '@/context/live';
import { NotificationsContext } from '@/context/notifications';

const MIN_INTERVAL = 60_000;

/**
 * Keeps the number of unread notifications for the bell and the dashboard.
 *
 * The live connection sends it whenever it changes. For when there is none, it
 * is also loaded after logging in, and again when the user opens another page
 * or comes back to this browser tab, but at most once a minute. The API only
 * accepts a limited number of requests, and the user's own come first.
 */
function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?._id;
  const { key: pageKey } = useLocation();
  const { connection } = useLive();
  const [unread, setUnread] = useState(0);
  const [latest, setLatest] = useState(null);

  const lastSent = useRef(0); // requests are numbered in the order they are sent
  const lastShown = useRef(0);
  const lastTime = useRef(0);

  const track = useCallback(async (request) => {
    lastSent.current += 1;
    lastTime.current = Date.now();
    const number = lastSent.current;

    const response = await request;
    // An answer that was overtaken by a newer one is out of date
    if (number > lastShown.current) {
      lastShown.current = number;
      setUnread(response.data.unread);
    }
    return response;
  }, []);

  // Forget everything when the user logs out. Answers that are still on their
  // way must not show up for whoever logs in next.
  useEffect(
    () => () => {
      lastShown.current = lastSent.current;
      lastTime.current = 0;
      setUnread(0);
      setLatest(null);
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return undefined;

    const check = () => {
      if (document.hidden || Date.now() - lastTime.current < MIN_INTERVAL) return;
      // Without an answer, the bell keeps the number it has
      track(getUnreadCount()).catch(() => {});
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [userId, pageKey, track]);

  useEffect(() => {
    if (!connection) return undefined;

    const receive = (message) => {
      // Answers that are still on their way may be older than this. If they
      // are newer, the server sends another message.
      lastShown.current = lastSent.current;
      setUnread(message.unread);
      setLatest({ newest: message.newest, total: message.total });
    };
    connection.on('notifications', receive);
    return () => connection.off('notifications', receive);
  }, [connection]);

  const value = useMemo(() => ({ unread, latest, track }), [unread, latest, track]);
  return (
    <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
  );
}

export { NotificationsProvider };
