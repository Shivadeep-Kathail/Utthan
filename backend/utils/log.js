/**
 * What the server writes down: one line for each request, and what went wrong.
 * In production as JSON, which a hosting service can search, otherwise as text.
 *
 * Nothing private ends up there. A request is only its pattern, such as
 * /api/campaign/:slug. Errors can repeat what somebody typed, so that is taken
 * out of them, see `clean`. When in doubt it takes out too much.
 */
const { AsyncLocalStorage } = require('node:async_hooks');

const isProduction = process.env.NODE_ENV === 'production';

/** Knows for all work, also after waiting, which request it belongs to. */
const requests = new AsyncLocalStorage();

/** Do this as a part of the request with this ID. */
exports.during = (id, work) => requests.run(id, work);

// In this order: the digits in a code could also be a phone number
const PRIVATE = [
  // Also a%40b.example, as in an address, and UPI IDs such as name@bank
  [/[^\s"'`<>()[\]{},:;=/?&]+(?:@|%40)[^\s"'`<>()[\]{},:;=/?&]+/gi, '[email]'],
  // Logins, the codes of reset links, keys and IDs
  [/\beyJ[\w.-]+/g, '[code]'],
  [/(?=[\w-]*\d)[\w-]{20,}/g, '[code]'],
  // 79.0882, 21.1458 or only one of them
  [/-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+/g, '[place]'],
  [/-?\d{1,3}\.\d{3,}/g, '[place]'],
  [/\+?\d(?:[\s().-]{0,2}\d){9,}/g, '[phone]'],
];

/** Text without email addresses, phone numbers, coordinates and long codes. */
const clean = (text) =>
  PRIVATE.reduce((rest, [pattern, name]) => rest.replace(pattern, name), text);

// The database and JSON.parse repeat what they were given like this
const QUOTED = /"(?:[^"\\]|\\.)*(?:"|$)|`[^`]*(?:`|$)/g;

/** What kind of error it is, and what it says without what somebody typed. */
const summarize = ({ name, code, message }) =>
  `${[name, code].filter(Boolean).join(' ')}: ${clean(
    String(message).replace(QUOTED, '"…"'),
  )}`;

/** That, and where it happened. */
const describe = (err) => {
  // Anything can be thrown, also a text that somebody typed
  if (typeof err?.message !== 'string') return `Not an error: ${typeof err}`;
  const places = String(err.stack)
    .split('\n')
    .filter((line) => line.startsWith('    at '))
    .map(clean);
  const cause =
    typeof err.cause?.message === 'string'
      ? [`Caused by ${summarize(err.cause)}`]
      : [];
  return [summarize(err), ...places, ...cause].join('\n');
};

/** Something went wrong. `err` is for errors that nobody expected. */
exports.error = (text, err) => {
  const request = requests.getStore();
  const message = clean(text);
  const details = err === undefined ? undefined : describe(err);
  if (isProduction) {
    const time = new Date().toISOString();
    console.error(
      JSON.stringify({ time, level: 'error', request, message, details }),
    );
    return;
  }
  const during = request ? ` (request ${request})` : '';
  console.error(`${message}${during}${details ? `: ${details}` : ''}`);
};

/** Where the lines about requests go. The tests collect them instead. */
exports.print = (line) => console.log(line);

/** A request was answered. `ms` is how long that took. */
exports.request = ({ id, method, route, status, ms }) => {
  const time = new Date();
  exports.print(
    isProduction
      ? JSON.stringify({
          time: time.toISOString(),
          level: 'info',
          request: id,
          method,
          route,
          status,
          ms,
        })
      : `${time.toLocaleTimeString('en-GB')}  ${id}  ${method} ${route} ${status}, ${ms} ms`,
  );
};
