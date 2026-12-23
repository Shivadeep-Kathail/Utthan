/**
 * The live connection to the server. LiveProvider opens and closes it.
 *
 * Messages from the server, always with the current values:
 *   progress       { slug, status, amountRaised | participantCount | items }
 *   notifications  { unread, total, newest }, for the logged-in user only
 *
 * Messages to the server:
 *   watch          the slug of the campaign on the screen, or null
 */

/** Make a connection, which is not open yet. The login cookie comes along. */
export async function createLiveConnection() {
  // Downloaded when it is first needed, so it doesn't slow down the first page
  const { io } = await import('socket.io-client');
  const { origin } = new URL(import.meta.env.VITE_API_BASE_URL, window.location.href);
  return io(origin, { autoConnect: false, forceNew: true, transports: ['websocket'] });
}
