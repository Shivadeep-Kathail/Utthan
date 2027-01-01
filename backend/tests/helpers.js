/**
 * Shared setup for the tests. Each test file gets its own database on the
 * temporary MongoDB started by run.js, and talks to the real Express app over
 * HTTP. Nothing in here can reach a database that isn't on 127.0.0.1, or
 * anything else that isn't on this computer.
 */
require('./offline');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const addressSearch = require('./fakeAddressSearch');
const brevo = require('./fakeBrevo');
const cloudinary = require('./fakeCloudinary');
const fakeGoogle = require('./fakeGoogle');

if (!process.env.TEST_DB_PORT) {
  throw new Error('Run the tests with "npm test", not directly.');
}

// Uploaded files go here, never into the real uploads folder
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'utthan-uploads-'));
process.once('exit', () => fs.rmSync(uploadDir, { recursive: true }));

// Photos are kept in that folder, or with TEST_CLOUDINARY in the one below. The
// settings are there in any case: scripts read config.env, but only for those
// that are missing
const photoSettings = Object.keys(cloudinary.SETTINGS).map((name) => [
  name,
  process.env.TEST_CLOUDINARY ? cloudinary.SETTINGS[name] : '',
]);

// Fake settings. These replace config.env, which is never loaded.
Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET_KEY: 'test-secret',
  JWT_EXPIRY: '1h',
  JWT_COOKIE_EXPIRY: '1',
  RAZORPAY_KEY_ID: 'test-key',
  RAZORPAY_KEY_SECRET: 'test-key-secret',
  RAZORPAY_WEBHOOK_SECRET: 'test-webhook-secret',
  // generalLimit.test.js sets its own, lower limit
  RATE_LIMIT_MAX: process.env.RATE_LIMIT_MAX || '100000',
  // rateLimit.test.js sets its own, lower limit
  AUTH_RATE_LIMIT_MAX: process.env.AUTH_RATE_LIMIT_MAX || '100000',
  // The browser tests run the website somewhere real
  FRONTEND_URL: process.env.TEST_FRONTEND_URL || 'http://frontend.test',
  UPLOAD_DIR: uploadDir,
  ...Object.fromEntries(photoSettings),
  // email.test.js sets its own. Empty for the same reason as those for photos
  BREVO_API_KEY: '',
  EMAIL_FROM: '',
  EMAIL_HOST: '',
  EMAIL_PORT: '',
  EMAIL_USERNAME: '',
  EMAIL_PASSWORD: '',
  // Empty for the same reason. addressSearch.test.js sets its own
  ADDRESS_SEARCH_CONTACT: '',
  ADDRESS_SEARCH_URL: '',
  // Also for the scripts that a test starts
  NODE_OPTIONS: `--require ${JSON.stringify(require.resolve('./offline'))}`,
  // Without it, there are no pages, like on your own computer
  WEBSITE_DIR: process.env.TEST_WEBSITE_DIR || '',
  // visitorAddress.test.js sets its own
  TRUST_PROXY: process.env.TRUST_PROXY || '',
  SHOW_VISITOR_ADDRESS: process.env.SHOW_VISITOR_ADDRESS || '',
  LIVE_CONNECTIONS_MAX: process.env.LIVE_CONNECTIONS_MAX || '1000',
  GOOGLE_CLIENT_ID: fakeGoogle.CLIENT_ID,
  GEMINI_API_KEY: 'test-gemini-key',
  GEMINI_MODEL: '',
  AI_DAILY_LIMIT: '',
  AI_VISITOR_LIMIT: '',
  // rateLimit.test.js sets its own, lower limits
  AI_RATE_LIMIT_MAX: process.env.AI_RATE_LIMIT_MAX || '100000',
  CONTACT_RATE_LIMIT_MAX: process.env.CONTACT_RATE_LIMIT_MAX || '100000',
  ADDRESS_RATE_LIMIT_MAX: process.env.ADDRESS_RATE_LIMIT_MAX || '100000',
});

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const socketClient = require('socket.io-client');

// Hashing is slow on purpose. The tests hash many passwords, so do it quickly.
const { hash } = bcrypt;
bcrypt.hash = (password) => hash(password, 4);

// Orders are created locally instead of calling Razorpay.
const razorpay = require('../config/razorpay.config');
razorpay.orders.create = async (order) => ({
  id: `order_${crypto.randomUUID()}`,
  ...order,
});

// Emails are collected here instead of being sent. A test can replace
// `mail.deliver` to act like a mail server that is down, or with `mail.send`,
// which is the real code.
const emails = [];
const email = require('../utils/email');
const mail = {
  deliver: async (message) => emails.push(message),
  send: email.sendEmail,
};
email.sendEmail = (message) => mail.deliver(message);

// Questions to Google Gemini are collected here and never leave this computer.
// A test can replace `gemini.respond` to answer in another way.
const gemini = {
  questions: [],
  /** What Google sends when the model wrote this text. */
  completed: (text) =>
    Response.json({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
    }),
  answer: { category: 'environment', tags: ['River Clean-up', 'volunteers'] },
  respond: () => gemini.completed(JSON.stringify(gemini.answer)),
};
const { fetch: realFetch } = globalThis;
globalThis.fetch = async (address, options) => {
  const { host } = new URL(address);
  if (host === cloudinary.HOST) return cloudinary.fetch(address, options);
  if (host === brevo.HOST) return brevo.fetch(address, options);
  if (host === addressSearch.HOST) return addressSearch.fetch(address, options);
  if (!host.endsWith('.googleapis.com')) return realFetch(address, options);
  const question = { address, ...options, body: JSON.parse(options.body) };
  gemini.questions.push(question);
  return gemini.respond(question);
};

// Google's public keys are never downloaded. A test can replace
// `google.sendKeys` to act like Google can't be reached.
const google = {
  signLogin: fakeGoogle.signLogin,
  sendKeys: async () => ({ certs: fakeGoogle.certificates }),
};
const { OAuth2Client } = require('google-auth-library');
if (!OAuth2Client.prototype.getFederatedSignonCertsAsync) {
  throw new Error('google-auth-library gets its keys in another way now.');
}
OAuth2Client.prototype.getFederatedSignonCertsAsync = () => google.sendKeys();

// One line for each request would hide the results of the tests
const log = require('../utils/log');
const logLines = [];
log.print = (line) => logLines.push(line);

const app = require('../app');
const live = require('../services/live');
const { atTime } = require('../utils/indiaTime');
const User = require('../models/userModel');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');

const UPI = { method: 'upi', upiId: 'creator@testbank' };

let server;
let io;
let baseUrl;
const clients = new Set();

/** Start the app on a free port, or on the given one. */
const start = async (port = 0) => {
  const name = `test_${crypto.randomBytes(6).toString('hex')}`;
  await mongoose.connect(
    `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${name}?directConnection=true`,
  );
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = app.listen(port, '127.0.0.1');
  io = live.attach(server);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  return server;
};

const stop = async () => {
  clients.forEach((client) => client.disconnect());
  server.closeAllConnections();
  await io.close(); // also stops the server
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};

const PASSWORD = 'Password123';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

/** Create a user directly in the database, already logged in. */
const makeUser = async (role = 'user', fields = {}) => {
  const _id = fields._id ?? new mongoose.Types.ObjectId();
  const user = {
    _id,
    name: `Test ${role}`,
    email: `${role}-${_id}@example.com`,
    password: passwordHash,
    role,
    isDeleted: false,
    ...fields,
  };
  await User.collection.insertOne(user);
  const token = jwt.sign({ id: _id }, process.env.JWT_SECRET_KEY, {
    expiresIn: '1h',
  });
  return { id: _id.toString(), name: user.name, email: user.email, token };
};

/** Read the login cookie from a response. */
const readToken = (res) =>
  res.headers.get('set-cookie')?.match(/jwt=([^;]*)/)?.[1];

/** Sign up through the API, with a real password. */
const signUp = async (name, fields = {}) => {
  const body = {
    name,
    email: `${name.toLowerCase()}@example.com`,
    password: PASSWORD,
    passwordConfirm: PASSWORD,
    ...fields,
  };
  const res = await request('POST', '/users/signup', { body });
  if (res.status !== 201) throw new Error(`Signup failed: ${res.text}`);
  return {
    id: res.data.user._id,
    name,
    email: body.email,
    token: readToken(res),
  };
};

const login = (email, password = PASSWORD) =>
  request('POST', '/users/login', { body: { email, password } });

/** Delete one's own account, with the password or what `body` has instead. */
const deleteMe = (as, body = { password: PASSWORD }) =>
  request('DELETE', '/users/deleteMe', { as, body });

/** Emails are sent after the answer, so wait for the one to this address. */
const emailTo = async (address) => {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const found = emails.findLast(({ email }) => email === address);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`No email to ${address}.`);
};

/**
 * An event that starts in so many days from now, and how many days it covers.
 * With a negative `inDays` it has started, or is over: see setEvent.
 */
const makeEvent = ({
  inDays = 7,
  days = 1,
  from = '10:00',
  to = '13:00',
} = {}) => ({
  eventStart: atTime(new Date(), inDays, from).toISOString(),
  eventEnd: atTime(new Date(), inDays + days - 1, to).toISOString(),
});

/** A valid request body for creating a campaign. */
const campaignBody = (fields = {}) => {
  const type = fields.type || 'fundraising';
  return {
    title: 'A perfectly valid title',
    description: 'A description that is long enough. '.repeat(3),
    type,
    category: 'education',
    coverImage: '/uploads/cover.png',
    location: {
      type: 'Point',
      coordinates: [79.0882, 21.1458],
      address: 'Nagpur, Maharashtra',
    },
    ...(type === 'fundraising' && { amountNeeded: 1000, payoutDetails: UPI }),
    ...(type === 'participation' && { participantGoal: 10, ...makeEvent() }),
    ...(type === 'goods-donation' && { items: [{ name: 'Rice', needed: 10 }] }),
    ...(type === 'community-drive' && {
      amountNeeded: 1000,
      payoutDetails: UPI,
      participantGoal: 10,
      ...makeEvent(),
      items: [{ name: 'Rice', needed: 10, unit: 'kg' }],
    }),
    ...fields,
  };
};

/**
 * Create a campaign directly in the database, in any state. One that was
 * approved has its original place, like after a real approval.
 */
const makeCampaign = (creator, fields = {}) => {
  const campaign = {
    ...campaignBody(fields),
    creator: creator.id,
    status: 'active',
    ...fields,
  };
  const isApproved = ['active', 'flagged', 'closed'].includes(campaign.status);
  return Campaign.create({
    ...(isApproved && { originalLocation: campaign.location.coordinates }),
    ...campaign,
  });
};

/**
 * Give a campaign any dates, also ones that have passed and that the app would
 * refuse. With `{}` it has none, like campaigns from before there were dates.
 */
const setEvent = ({ _id }, { eventStart, eventEnd }) =>
  Campaign.collection.updateOne(
    { _id },
    eventStart
      ? {
          $set: {
            eventStart: new Date(eventStart),
            eventEnd: new Date(eventEnd),
          },
        }
      : { $unset: { eventStart: 1, eventEnd: 1 } },
  );

/**
 * Send a request. `as` is a user from makeUser, or nothing when logged out.
 * `raw` sends text exactly as given instead of turning `body` into JSON.
 */
const request = async (method, path, { as, body, raw, headers = {} } = {}) => {
  const res = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(as && { Cookie: `jwt=${as.token}` }),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Empty or non-JSON response
  }
  return {
    status: res.status,
    text,
    json,
    data: json?.data,
    headers: res.headers,
  };
};

/** Refused by a limit, with this message, in the form that every error has. */
const assertRefused = (res, message) => {
  assert.equal(res.status, 429, res.text);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(res.json, { status: 'fail', message });
};

/** Upload a file the way the website does, claiming any name and type. */
const upload = (
  as,
  content,
  { name = 'photo.png', type = 'image/png' } = {},
) => {
  const form = new FormData();
  form.append('image', new Blob([content], { type }), name);
  return request('POST', '/upload', { as, raw: form });
};

/**
 * Open a live connection like the website does. `received` collects every
 * message as [event, content].
 */
const connect = async (as, { headers = {}, ...options } = {}) => {
  const client = socketClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    extraHeaders: {
      Origin: process.env.FRONTEND_URL,
      ...(as && { Cookie: `jwt=${as.token}` }),
      ...headers,
    },
    ...options,
  });
  clients.add(client);
  client.received = [];
  client.onAny((...message) => client.received.push(message));
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  return client;
};

/** Request an address outside /api, such as an uploaded file. */
const open = (path, options) => fetch(`${baseUrl}${path}`, options);

const sign = (secret, text) =>
  crypto.createHmac('sha256', secret).update(text).digest('hex');

const createOrder = (as, campaign, amount) =>
  request('POST', '/payments/create-order', {
    as,
    body: { campaign: campaign._id, amount },
  });

/** The website confirms a payment, with the signature Razorpay gave it. */
const verifyPayment = (as, order, paymentId = `pay_${order.id}`) =>
  request('POST', '/payments/verify-payment', {
    as,
    body: {
      order_id: order.id,
      payment_id: paymentId,
      signature: sign(
        process.env.RAZORPAY_KEY_SECRET,
        `${order.id}|${paymentId}`,
      ),
    },
  });

/** Razorpay calls our webhook with any text, correctly signed. */
const sendWebhook = (raw, headers = {}) =>
  request('POST', '/webhooks/razorpay', {
    raw,
    headers: {
      'Content-Type': 'application/json',
      'X-Razorpay-Signature': sign(process.env.RAZORPAY_WEBHOOK_SECRET, raw),
      ...headers,
    },
  });

/** Razorpay reports what happened to a payment. */
const paymentEvent = (event, order, fields = {}) =>
  sendWebhook(
    JSON.stringify({
      event: `payment.${event}`,
      payload: {
        payment: {
          entity: {
            id: `pay_${order.id}`,
            order_id: order.id,
            amount: order.amount,
            currency: order.currency,
            status: event,
            ...fields,
          },
        },
      },
    }),
  );

module.exports = {
  start,
  stop,
  request,
  assertRefused,
  makeUser,
  signUp,
  login,
  deleteMe,
  readToken,
  upload,
  uploadDir,
  connect,
  /** The server's side of the live connections. */
  getIo: () => io,
  open,
  /** What was written about each request, see utils/log.js. */
  logLines,
  emails,
  emailTo,
  mail,
  PASSWORD,
  makeCampaign,
  campaignBody,
  makeEvent,
  setEvent,
  createOrder,
  verifyPayment,
  sendWebhook,
  paymentEvent,
  razorpay,
  addressSearch,
  brevo,
  cloudinary,
  gemini,
  google,
  UPI,
  User,
  Campaign,
  Donation,
  mongoose,
};
