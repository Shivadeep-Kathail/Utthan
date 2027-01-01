/**
 * The accounts of the made-up people in scripts/demoData.js. Everybody can read
 * their addresses there, and sign up with one that isn't taken yet.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');

// example.com belongs to nobody, so no email can ever arrive there. What the
// demo accounts made is recognised by this ending
const EMAIL_END = '@demo.example.com';

const isDemoEmail = (email) => email.endsWith(EMAIL_END);

/**
 * The id of something in the demo, the same in every run. So the next run finds
 * what is already there, and the database itself refuses to have it twice.
 */
const toDemoId = (name) =>
  new mongoose.Types.ObjectId(
    crypto
      .createHash('sha256')
      .update(`utthan demo ${name}`)
      .digest('hex')
      .slice(0, 24),
  );

/** One of ours, and not a stranger who has signed up with its address. */
const isDemoAccount = ({ _id, email }) =>
  isDemoEmail(email) && toDemoId(email).equals(_id);

module.exports = { EMAIL_END, isDemoEmail, isDemoAccount, toDemoId };
