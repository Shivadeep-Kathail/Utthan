/**
 * Writes one line for each request into the log, and gives it an ID. The ID is
 * also in the answer, as X-Request-Id, and in the lines about its errors. So
 * all that belongs together can be found, without anything about the visitor.
 *
 * The address isn't in it, only its pattern: /api/campaign/:slug
 */
const crypto = require('crypto');
const path = require('path');
const log = require('../utils/log');

/**
 * The pattern of the route for an address, or null. It asks the routers
 * themselves, because a request can be refused before it gets to its route, for
 * example by a rate limit.
 *
 * `match` and `stack` are how Express does it, but they aren't documented. If an
 * update changes them, requestLog.test.js fails.
 */
const findPattern = ({ stack }, method, address) => {
  for (const layer of stack) {
    if (!layer.match(address)) continue;
    const { route, handle, path: start } = layer;
    // The last route in app.js takes every address that isn't there
    if (route?.path === '/*splat') return null;
    if (route?.methods[method]) return route.path;

    const inside = handle.stack
      ? findPattern(handle, method, address.slice(start.length) || '/')
      : null;
    if (inside) return start + inside.replace(/^\/$/, '');
  }
  return null;
};

const describeRoute = (req, res, address) => {
  if (res.locals.isPage) return 'page';
  try {
    const method = req.method === 'HEAD' ? 'get' : req.method.toLowerCase();
    return findPattern(req.app.router, method, address) ?? 'unknown';
  } catch {
    return 'unknown'; // an address that can't be read, such as /%E0%A4%A
  }
};

const isFile = (address) =>
  !address.startsWith('/api/') && path.posix.basename(address).includes('.');

/** The hosting service asks all the time, and a page has many files. */
const isLeftOut = ({ method }, address) =>
  address.startsWith('/api/health') ||
  isFile(address) ||
  // The browser asks by itself whether it may send the real request
  method === 'OPTIONS';

module.exports = (req, res, next) => {
  const id = crypto.randomBytes(6).toString('hex');
  const address = req.path; // the routers change it later
  const start = performance.now();
  res.set('X-Request-Id', id);

  res.once('close', () => {
    if (isLeftOut(req, address)) return;
    log.request({
      id,
      method: req.method,
      route: describeRoute(req, res, address),
      // The visitor may have left before the end of the answer
      status: res.writableFinished ? res.statusCode : 'cut off',
      ms: Math.round(performance.now() - start),
    });
  });
  log.during(id, next);
};
