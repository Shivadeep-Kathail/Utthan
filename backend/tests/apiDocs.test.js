/**
 * Does docs/openapi.json still fit the code? Every route has to be described in
 * it, and everything it describes has to be a route.
 *
 * It only compares methods and addresses. What a request needs and what comes
 * back has to be kept up to date by hand.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Express doesn't keep the address that a router was added with, such as
// /api/users. So this has to note it down, before app.js adds them.
const addresses = new Map();
const { use } = express.Router.prototype;
express.Router.prototype.use = function (...args) {
  const before = this.stack.length;
  use.apply(this, args);
  const address = typeof args[0] === 'string' ? args[0] : '';
  this.stack.slice(before).forEach((layer) => addresses.set(layer, address));
  return this;
};

require('./helpers'); // has the settings that app.js needs
const app = require('../app');
const docs = require('../../docs/openapi.json');

/** /api/campaign/:slug → /api/campaign/{slug}, the way OpenAPI writes it. */
const describe = (method, address) => {
  const path = address.replace(/(?<=.)\/$/, '').replace(/:(\w+)/g, '{$1}');
  return `${method.toUpperCase()} ${path}`;
};

/**
 * Every route, such as "GET /api/users/me".
 *
 * `stack` is how Express does it, but it isn't documented. If an update changes
 * it, nothing is found here, and the test fails.
 */
const listRoutes = ({ stack }, start = '') =>
  stack.flatMap((layer) => {
    const { route, handle } = layer;
    if (handle.stack) return listRoutes(handle, start + addresses.get(layer));
    // The last route in app.js takes every address that isn't there
    if (!route || route.path === '/*splat') return [];
    return Object.keys(route.methods).map((method) =>
      describe(method, start + route.path),
    );
  });

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

const listDescribed = () =>
  Object.entries(docs.paths).flatMap(([path, operations]) =>
    Object.keys(operations)
      // An address can also have a text or parameters for all of its methods
      .filter((key) => METHODS.includes(key))
      .map((method) => `${method.toUpperCase()} ${path}`),
  );

test('docs/openapi.json has all routes of the API, and nothing else', () => {
  const routes = new Set(listRoutes(app.router));
  const described = new Set(listDescribed());
  assert.deepEqual(
    {
      missingInTheDocs: [...routes.difference(described)],
      missingInTheCode: [...described.difference(routes)],
    },
    { missingInTheDocs: [], missingInTheCode: [] },
  );
});
