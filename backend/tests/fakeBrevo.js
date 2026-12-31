/**
 * Stands in for Brevo, with the part of it that services/brevo.js uses. The
 * emails are only in memory.
 *
 * https://developers.brevo.com/reference/sendtransacemail
 */
const HOST = 'api.brevo.com';
const SETTINGS = {
  BREVO_API_KEY: 'xkeysib-made-up-brevo-key',
  EMAIL_FROM: 'sender@utthan.example',
};

const fail = (status, code, message) =>
  Response.json({ code, message }, { status });

const brevo = {
  HOST,
  SETTINGS,
  /** What was accepted, as it was asked for. */
  sent: [],
  /** Every time it was asked, also when it refused. */
  attempts: 0,
  fail,
  accept: (email) => {
    brevo.sent.push(email);
    return Response.json({ messageId: '<1@relay.example>' }, { status: 201 });
  },
  /** A test can replace this to act like Brevo refuses or is down. */
  respond: (email) => brevo.accept(email),
  /** What fetch gives for an address of Brevo. */
  fetch: async (address, { method, headers, body }) => {
    brevo.attempts += 1;
    const { pathname } = new URL(address);
    if (`${method} ${pathname}` !== 'POST /v3/smtp/email') {
      return fail(404, 'document_not_found', 'Not found');
    }
    if (headers['Content-Type'] !== 'application/json') {
      return fail(406, 'not_acceptable', 'Not JSON');
    }
    if (headers['api-key'] !== SETTINGS.BREVO_API_KEY) {
      return fail(401, 'unauthorized', 'Key not found');
    }
    return brevo.respond(JSON.parse(body));
  },
};

module.exports = brevo;
