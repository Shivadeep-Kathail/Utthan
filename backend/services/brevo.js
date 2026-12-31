/**
 * Sends emails through Brevo, over HTTPS. Render's free plan, for example,
 * blocks the ports that mail servers use. utils/email.js uses this once there
 * is a key for it.
 *
 * Its errors end up in the log. They have Brevo's status and code, and what
 * that means in our own words. Brevo's words are left out, because they can
 * repeat the email address.
 *
 * https://developers.brevo.com/reference/sendtransacemail
 */
const { getBrevo } = require('../config/settings');

const ADDRESS = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT = 30 * 1000;

/** What to check, and why. scripts/sendTestEmail.js has more words for each. */
const REASONS = {
  key: "It doesn't know the key in BREVO_API_KEY.",
  address: 'It blocks the internet address of this server.',
  keyOrAddress:
    "It doesn't know the key in BREVO_API_KEY, or it blocks the internet address of this server.",
  sender: "It doesn't accept the sender in EMAIL_FROM.",
  account:
    "The account can't send: it isn't active yet, or has no emails left today.",
};

/**
 * Brevo gives a wrong key and a blocked address the same status and code, so
 * only its words tell them apart. They aren't in its documentation. When they
 * change, "keyOrAddress" is still right.
 */
const findCheck = ({ status }, { code, message }) => {
  if (
    status === 402 ||
    status === 403 ||
    /credit/i.test(`${code} ${message}`)
  ) {
    return 'account';
  }
  if (status === 401) {
    if (/key not found/i.test(message)) return 'key';
    return /not verified|\bIP\b/i.test(message) ? 'address' : 'keyOrAddress';
  }
  return /sender/i.test(message) ? 'sender' : undefined;
};

const parse = (text) => {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
};

/**
 * Send an email, or throw an error. It has a `status` when Brevo refused, so
 * nothing was sent. Without one, nobody knows. `check` is what to look at.
 */
exports.send = async ({ to, subject, text }) => {
  const { key, from } = getBrevo();
  const sender = { name: 'Utthan', email: from };
  let res, answer;
  try {
    res = await fetch(ADDRESS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': key },
      body: JSON.stringify({
        sender,
        // Brevo puts an address of its own in place of one at Gmail. Answers
        // still have to reach us
        replyTo: sender,
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    answer = parse(await res.text());
  } catch (err) {
    const reason = err.cause?.code ?? err.name;
    throw Object.assign(new Error(`Brevo didn't answer (${reason}).`), {
      check: 'connection',
    });
  }
  if (res.ok) return;

  // All known codes look like this, and an email address never does
  const [code = 'without a code'] =
    String(answer.code ?? '').match(/^[a-z_ -]{1,60}$/i) ?? [];
  const check = findCheck(res, answer);
  const reason = check ? ` ${REASONS[check]}` : '';
  throw Object.assign(
    new Error(`Brevo answered ${res.status} ${code}.${reason}`),
    { status: res.status, check },
  );
};
