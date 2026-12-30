/**
 * The internet address of a visitor, for limits per visitor.
 *
 * On a host, every request comes from a proxy, which adds the address it got it
 * from to X-Forwarded-For. Visitors can write anything into that list too, but
 * only at its start. So we count from our side: TRUST_PROXY is how many proxies
 * there are, and the address before those is the visitor's.
 */
const proxyAddr = require('proxy-addr');
const { ipKeyGenerator } = require('express-rate-limit');

const PROXIES = Number(process.env.TRUST_PROXY) || 0;

/** For Express, so that its req.ip is the same address. */
exports.isProxy = (address, position) => position < PROXIES;

/** All addresses a request came through, starting at our side. */
exports.listAddresses = (req) => proxyAddr.all(req);

/**
 * Where to count a visitor. With IPv6, one person has a whole network of
 * addresses, which count as one, like in the limits of express-rate-limit.
 */
exports.getVisitorKey = (req) =>
  ipKeyGenerator(proxyAddr(req, exports.isProxy) ?? '');
