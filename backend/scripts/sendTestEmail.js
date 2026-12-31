/**
 * Send one email like the one for a forgotten password, to see whether emails
 * work, who they come from and where they land. The link in it is made up.
 *
 *   node scripts/sendTestEmail.js <email>
 *
 * It uses the settings in config.env and needs no database. It never prints the
 * key or the email address, so what it says can be shown to others.
 */
const path = require('path');
const { isEmail } = require('validator');

const KEY = [
  'The key: copy BREVO_API_KEY again from https://app.brevo.com/settings/keys/api',
  '  It starts with xkeysib-. One that starts with xsmtpsib- is for something else.',
];
const ADDRESS = [
  'A blocked internet address: Brevo only takes emails from addresses it knows.',
  '  It may have sent you an email to confirm this one. Or add it on brevo.com, in',
  '  the menu at the top right under Security, Authorized IPs.',
];
const SENDER = [
  'The sender: EMAIL_FROM has to be confirmed at https://app.brevo.com/senders',
];

/** What to check, for each `check` of services/brevo.js. */
const ADVICE = {
  key: KEY,
  address: ADDRESS,
  keyOrAddress: [...KEY, ...ADDRESS],
  sender: SENDER,
  account: [
    'Your account: open https://app.brevo.com and look for a message. It may not be',
    '  active for sending yet, or have no emails left today.',
  ],
  connection: [
    'Your internet connection. If it works, wait a few minutes and try again.',
  ],
};
const ANYTHING = [...KEY, ...SENDER, ...ADDRESS];

const ACCEPTED = [
  'Brevo accepted the email. It should arrive within a few minutes. Look at:',
  '- where it is: in the inbox, or in the spam folder',
  '- who it is from',
  '- where the link leads: it should open the page "Set a new password". The link is',
  '  made up, so that page refuses a new password',
  '',
  "It doesn't arrive? Brevo can still drop it, for example when the sender isn't",
  'confirmed. It only says so at https://app.brevo.com/transactional/email/logs',
];

/** `say` gets one line at a time. Returns whether the email was accepted. */
const sendTestEmail = async (email, say) => {
  // Not at the top: they read settings that config.env may have
  const { getBrevo } = require('../config/settings');
  const { makeCode, writeEmail } = require('../services/passwordReset');
  const { sendEmail } = require('../utils/email');

  const isBrevo = getBrevo() !== null;
  const who = isBrevo ? 'Brevo' : 'The mail server';
  if (!isBrevo) {
    say(
      'BREVO_API_KEY is empty, so this goes to the mail server in EMAIL_HOST.',
    );
  }
  try {
    await sendEmail({ email, ...writeEmail('there', makeCode()) });
  } catch (err) {
    say(
      err.status
        ? `${who} did NOT accept the email.`
        : 'The email was most likely NOT sent.',
    );
    say(err.message);
    if (isBrevo) {
      say('');
      say('Check:');
      (ADVICE[err.check] ?? ANYTHING).forEach((line) => say(line));
    }
    return false;
  }
  if (isBrevo) ACCEPTED.forEach((line) => say(line));
  else say('The mail server accepted the email.');
  return true;
};

const main = async () => {
  const [email, ...others] = process.argv.slice(2);
  if (!isEmail(email ?? '') || others.length > 0) {
    throw new Error('Usage: node scripts/sendTestEmail.js <email>');
  }
  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  if (!process.env.BREVO_API_KEY && !process.env.EMAIL_HOST) {
    throw new Error('Add BREVO_API_KEY and EMAIL_FROM to config.env first.');
  }
  if (!(await sendTestEmail(email, console.log))) process.exitCode = 1;
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = sendTestEmail;
