import axiosClient from '@/api/axiosClient';

/**
 * Notification API calls. Everyone only ever gets their own.
 *
 * Each notification: { _id, type, title, text, link, readAt, createdAt }
 *   link    a page of this site, missing when there is nothing to open
 *   readAt  null while it is unread
 *
 * Every answer has data.unread, the number of unread notifications.
 */
const PAGE_SIZE = 20;

/** Newest first: { total, page, totalPages, data: { notifications, unread } } */
export function getNotifications(page) {
  return axiosClient
    .get('/notifications', { params: { page, limit: PAGE_SIZE } })
    .then((res) => res.data);
}

/** For the bell, in the background. A 401 is ignored, see axiosClient. */
export function getUnreadCount() {
  return axiosClient.get('/notifications/unread-count').then((res) => res.data);
}

export function markAsRead(id) {
  return axiosClient.patch(`/notifications/${id}/read`).then((res) => res.data);
}

export function markAllAsRead() {
  return axiosClient.patch('/notifications/read-all').then((res) => res.data);
}

export function deleteNotification(id) {
  return axiosClient.delete(`/notifications/${id}`).then((res) => res.data);
}

/** Delete all of them that were created up to this time (a `createdAt`). */
export function clearNotifications(until) {
  return axiosClient
    .delete('/notifications', { params: { until } })
    .then((res) => res.data);
}
