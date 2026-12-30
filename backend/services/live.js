/**
 * Live updates: open pages are told what has changed, over a WebSocket.
 *
 *   progress       the totals of the campaign somebody is looking at
 *   notifications  how many a user has and how many are unread, and the id of
 *                  the newest
 *
 * A message always has the current values, never "5 more". So nothing is lost
 * when one doesn't arrive: a page that reconnects gets the values of that
 * moment. No message ever has a name or a single donation in it.
 *
 * The functions that send something never throw, and do nothing when nobody is
 * connected. The site works without them, people then have to reload.
 */
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');
const FRONTEND_URL = require('../config/frontendUrl');
const { findUser, readLogin } = require('../middleware/auth');
const Notification = require('../models/notificationModel');
const safely = require('../utils/safely');
const { getVisitorKey } = require('../utils/visitorAddress');
const progress = require('./campaignProgress');

const MINUTE = 60 * 1000;
// Nobody opens more campaigns than this in a minute
const MAX_WATCHES = 60;
const MAX_TIMEOUT = 2 ** 31 - 1; // the longest a timer can wait: 24 days
// From one internet address. A whole hostel or college often shares one
const MAX_CONNECTIONS = Number(process.env.LIVE_CONNECTIONS_MAX) || 50;

// Socket.IO sends to "rooms", which connections are put in below
const campaignRoom = (id) => `campaign:${id}`;
const userRoom = (id) => `user:${id}`;
const accountRoom = (id) => `account:${id}`;
const sessionRoom = (token) => `session:${token}`;

let io = null;

/**
 * Make a function that sends the current values to a room, or to one
 * connection in it.
 *
 * For each room, one at a time. If two changes were looked up at the same
 * moment, the older values could arrive last and stay on people's screens.
 * Changes that come in meanwhile are sent together afterwards.
 */
const sender = (event, toRoom, read) => {
  const waiting = new Map(); // room → who is waiting for newer values

  return safely('Live update failed', async (id, receiver = toRoom(id)) => {
    const room = toRoom(id);
    if (!io?.sockets.adapter.rooms.has(room)) return;
    if (waiting.has(room)) {
      waiting.get(room).add(receiver);
      return;
    }

    try {
      let receivers = new Set([receiver]);
      while (receivers.size > 0) {
        waiting.set(room, new Set());
        const values = await read(id);
        if (values) io.to([...receivers]).emit(event, values);
        receivers = waiting.get(room);
      }
    } finally {
      waiting.delete(room);
    }
  });
};

/** Call this after saving anything that campaignProgress.read returns. */
exports.campaignChanged = sender('progress', campaignRoom, (id) =>
  progress.read(id),
);

/** Call this after adding, reading or deleting notifications of a user. */
exports.notificationsChanged = sender(
  'notifications',
  userRoom,
  async (userId) => {
    const [unread, total, newest] = await Promise.all([
      Notification.countDocuments({ recipient: userId, readAt: null }),
      Notification.countDocuments({ recipient: userId }),
      Notification.findOne({ recipient: userId })
        .sort('-createdAt -_id')
        .select('_id'),
    ]);
    return { unread, total, newest: newest?._id ?? null };
  },
);

/** The person logged out. Their logins on other devices stay. */
exports.endSession = (token) => {
  // A cookie can also be read as a list, which is never a login
  if (typeof token !== 'string') return;
  io?.in(sessionRoom(token)).disconnectSockets(true);
};

/** Every login of this account has ended, on all devices. */
exports.endAllSessions = (userId) => {
  io?.in(accountRoom(userId)).disconnectSockets(true);
};

/**
 * Give a connection the notifications of the user who is logged in, going by
 * the cookie it was opened with. Everyone else is a visitor.
 */
const signIn = async (socket) => {
  let login;
  try {
    cookieParser()(socket.request, null, () => {});
    login = readLogin(socket.request);
    // Before the user is checked. If the password changes during the check,
    // endAllSessions already finds this connection.
    socket.join([accountRoom(login.id), sessionRoom(login.token)]);
    await findUser(login);
  } catch (err) {
    if (err.statusCode === 401) return;
    socket.disconnect(true); // the page tries again
    throw err;
  }
  if (!socket.connected) return;

  const timer = setTimeout(
    () => socket.disconnect(true),
    Math.min(login.exp * 1000 - Date.now(), MAX_TIMEOUT),
  );
  socket.once('disconnect', () => clearTimeout(timer));

  socket.join(userRoom(login.id));
  await exports.notificationsChanged(login.id, socket.id);
};

/** The HTTP rate limit doesn't count these, so they have their own. */
const isFlooding = ({ data }) => {
  if (Date.now() - (data.countedSince ?? 0) >= MINUTE) {
    data.countedSince = Date.now();
    data.watches = 0;
  }
  data.watches += 1;
  return data.watches > MAX_WATCHES;
};

/**
 * The page now shows the campaign with this slug, or none (null). One at a
 * time: a new one takes the place of the last one.
 */
const watch = async (socket, slug, reply) => {
  if (socket.data.room) socket.leave(socket.data.room);
  socket.data.room = null;
  const request = Symbol('request');
  socket.data.request = request;

  let campaign = null;
  if (typeof slug === 'string') {
    if (isFlooding(socket)) {
      socket.disconnect(true);
      return;
    }
    campaign = await progress.findPublic({ slug });
  }
  // The visitor may have opened another page during the search, or left
  const isCurrent = socket.connected && socket.data.request === request;
  const isWatching = campaign !== null && isCurrent;
  if (isWatching) {
    socket.data.room = campaignRoom(campaign._id);
    socket.join(socket.data.room);
  }
  if (typeof reply === 'function') reply({ watching: isWatching });
  if (isWatching) await exports.campaignChanged(campaign._id, socket.id);
};

const connections = new Map(); // visitor → how many are open

/**
 * Is there room for another connection of this visitor? If so, it counts from
 * now until it is closed, whether it is ever used or not.
 */
const takePlace = (request) => {
  const visitor = getVisitorKey(request);
  const count = connections.get(visitor) ?? 0;
  if (count >= MAX_CONNECTIONS) return false;

  connections.set(visitor, count + 1);
  request.socket.once('close', () => {
    const left = connections.get(visitor) - 1;
    if (left > 0) connections.set(visitor, left);
    else connections.delete(visitor);
  });
  return true;
};

/** Accept live connections on the server that also answers the API. */
exports.attach = (server) => {
  io = new Server(server, {
    serveClient: false,
    // Without the older way of long HTTP requests, which would need its own
    // rate limit
    transports: ['websocket'],
    maxHttpBufferSize: 10_000,
    // A browser lets any website open a WebSocket to us, with the visitor's
    // cookie, but always says which website it was
    allowRequest: (request, done) => {
      const { origin } = request.headers;
      const isOurs = origin === undefined || origin === FRONTEND_URL;
      done(null, isOurs && takePlace(request));
    },
  });

  io.on('connection', (socket) => {
    socket.on(
      'watch',
      safely('Watching failed', (slug, reply) => watch(socket, slug, reply)),
    );
    safely('Live login failed', signIn)(socket);
  });
  return io;
};

/**
 * End all connections and stop the server they came to. Done when the requests
 * it is still answering are finished.
 */
exports.close = () => io.close();
