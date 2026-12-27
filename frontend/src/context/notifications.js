import { createContext, useContext } from 'react';

/** Filled by NotificationsProvider. */
export const NotificationsContext = createContext(null);

/**
 *   unread  the number for the bell, null until it is known
 *   latest  { newest, total } from the live connection, null until it told us:
 *           the id of the newest one (null when there are none), and how many
 *           there are
 *   track   wrap a request from notifications.api.js in this, so that its
 *           answer also updates that number
 */
export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (context === null) {
    throw new Error('useNotifications must be used within a NotificationsProvider');
  }
  return context;
}
