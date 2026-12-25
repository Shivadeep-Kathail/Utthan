/**
 * Stands in for Google when people log in with it. It signs logins with a key
 * of its own, and the tests make the app trust that key instead of Google's.
 * Everything else is checked by the real code.
 *
 * The browser tests sign in one process and check in another. They share a key
 * through TEST_GOOGLE_KEY (see frontend/playwright.config.js).
 */
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const KEY_ID = 'test-google-key';

const makeKey = () =>
  crypto
    .generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' });

const privateKey = process.env.TEST_GOOGLE_KEY || makeKey();
const publicKey = crypto
  .createPublicKey(privateKey)
  .export({ type: 'spki', format: 'pem' });

/**
 * What Google gives the browser after somebody chose their account. `fields`
 * replace what it says, and `key` signs it with another key.
 */
const signLogin = (fields, { key = privateKey, ...options } = {}) =>
  jwt.sign(
    {
      iss: 'https://accounts.google.com',
      aud: CLIENT_ID,
      email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 60 * 60,
      ...fields,
    },
    key,
    { algorithm: 'RS256', keyid: KEY_ID, ...options },
  );

module.exports = {
  CLIENT_ID,
  /** In the form the app gets Google's keys in. */
  certificates: { [KEY_ID]: publicKey },
  makeKey,
  publicKey,
  signLogin,
};
