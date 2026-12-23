import { createContext, useContext } from 'react';

/** Filled by NotificationsProvider. */
export const NotificationsContext = createContext(null);

/**
 *   unread  the number for the bell
 *   newest  the id of the newest one, when the live connection told us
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
