/**
 * The accounts of the made-up people in scripts/demoData.js. Everybody can read
 * their addresses there.
 */

// example.com belongs to nobody, so no email can ever arrive there. What the
// demo accounts made is recognised by this ending
const EMAIL_END = '@demo.example.com';

const isDemoEmail = (email) => email.endsWith(EMAIL_END);

module.exports = { EMAIL_END, isDemoEmail };
