/**
 * Nothing in the tests may leave this computer, whatever package it comes from.
 * helpers.js loads this, and so does every program that a test starts.
 */
const net = require('node:net');

const HERE = ['localhost', '127.0.0.1', '::1'];
const { connect } = net.Socket.prototype;

/** connect(path), connect(port, host) or connect({ port, host }) */
const readHost = ([first, second]) => {
  const [target] = Array.isArray(first) ? first : [first]; // Node's own calls
  if (target !== null && typeof target === 'object') {
    return target.path ? 'localhost' : (target.host ?? 'localhost');
  }
  const isPath = typeof target === 'string' && !/^\d+$/.test(target);
  return !isPath && typeof second === 'string' ? second : 'localhost';
};

net.Socket.prototype.connect = function (...args) {
  const host = readHost(args);
  if (HERE.includes(host)) return connect.apply(this, args);
  const err = new Error(`A test tried to reach ${host}.`);
  return this.destroy(Object.assign(err, { code: 'EOFFLINE' }));
};
