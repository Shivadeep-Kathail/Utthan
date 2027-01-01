/**
 * The email with a link to choose a new password. It works once, for 10
 * minutes.
 *
 * One account gets at most one a minute and five a day, whoever asks for them.
 * Otherwise anybody could fill the inbox of somebody else, and use up the
 * emails that the website can send in a day.
 */
const crypto = require('crypto');
const FRONTEND_URL = require('../config/frontendUrl');
const User = require('../models/userModel');
const { isDemoEmail } = require('../utils/demoAccounts');
const { sendEmail } = require('../utils/email');
const safely = require('../utils/safely');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const LINK_WORKS = 10 * MINUTE;
const MOST_A_DAY = 5;

const makeCode = () => crypto.randomBytes(32).toString('hex');

/** Only this is saved, so nobody can use what is in the database as a link. */
const hashCode = (code) =>
  crypto.createHash('sha256').update(code).digest('hex');

/**
 * Without the name of the account, or anything else that somebody typed. People
 * can sign up with the address of somebody else, and we would then send them
 * whatever is in the name.
 *
 * It stays plain text. Brevo leaves that alone, but may change the links in an
 * email with HTML.
 */
const writeEmail = (code) => ({
  subject: 'Reset your Utthan password',
  message: [
    'Hello,',
    'Open this link to choose a new Utthan password. It works once and expires in 10 minutes.',
    // Browsers keep what comes after "#" to themselves, so no log can have it
    `${FRONTEND_URL}/reset-password#${code}`,
    "If you didn't ask for this, ignore this email. Nothing changes then.",
  ].join('\n\n'),
});

/**
 * Save the code of a new link, unless this account had its emails. Returns
 * whether it was saved.
 *
 * It is all one update. So of many requests at the same moment, only one can
 * see that there is an email left. And a request that gets none also leaves the
 * code alone: the link that was sent before still works.
 */
const saveCode = async (userId, code, now) => {
  const notSince = (time) => ({ $not: { $gt: new Date(now - time) } });
  const { modifiedCount } = await User.updateOne(
    {
      _id: userId,
      ...User.ACTIVE,
      // The newest is first, so the last one is the fifth from the end
      'passwordResetEmails.0': notSince(MINUTE),
      [`passwordResetEmails.${MOST_A_DAY - 1}`]: notSince(DAY),
    },
    {
      $set: {
        passwordResetToken: hashCode(code),
        passwordResetTokenExpiry: new Date(now.getTime() + LINK_WORKS),
      },
      $push: {
        passwordResetEmails: { $each: [now], $position: 0, $slice: MOST_A_DAY },
      },
    },
  );
  return modifiedCount === 1;
};

/**
 * Send a new link to this person, if there is an email left for them. Nobody
 * waits for it, so what goes wrong is only in the log.
 */
const sendLink = safely('A password reset email failed', async (user) => {
  // It would never arrive, and strangers could use up the emails of a day
  if (isDemoEmail(user.email)) return;

  const now = new Date();
  const code = makeCode();
  if (!(await saveCode(user._id, code, now))) return;

  try {
    await sendEmail({ email: user.email, ...writeEmail(code) });
  } catch (err) {
    // It was refused, so it doesn't count. Without an answer it does, because
    // it may still arrive
    if (err.status) {
      await User.updateOne(
        { _id: user._id },
        { $pull: { passwordResetEmails: now } },
      );
    }
    throw err;
  }
});

module.exports = { hashCode, makeCode, sendLink, writeEmail };
