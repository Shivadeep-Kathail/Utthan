/** The real code that sends emails, with stand-ins for Brevo and a mail server. */
const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const t = require('./helpers');
const passwordReset = require('../services/passwordReset');
const { sendEmail } = require('../utils/email');
const sendTestEmail = require('../scripts/sendTestEmail');

const { brevo } = t;
const { respond } = brevo;
const { BREVO_API_KEY: KEY, EMAIL_FROM: FROM } = brevo.SETTINGS;
const EMAIL = {
  email: 'asha@example.com',
  subject: 'A subject',
  message: 'Hello,\n\nhttp://frontend.test/reset-password#secret-code',
};
// Must never be in a log line or in an error
const PRIVATE = [
  KEY,
  FROM,
  EMAIL.email,
  EMAIL.subject,
  'Hello',
  'secret-code',
  'reset-password',
  'mail-password',
];
const assertNothingPrivate = (text) => {
  for (const one of PRIVATE) assert.ok(!text.includes(one), `${one}: ${text}`);
};

before(() => t.start());
after(t.stop);
beforeEach(() => {
  brevo.sent.length = 0;
  brevo.attempts = 0;
  brevo.respond = respond;
  t.mail.deliver = t.mail.send;
  Object.assign(process.env, brevo.SETTINGS);
});

const failure = async () => {
  const err = await sendEmail(EMAIL).then(
    () => assert.fail('It was sent'),
    (reason) => reason,
  );
  assertNothingPrivate(err.stack);
  return err;
};

/** What Brevo says in these cases, as far as people have reported it. */
const REFUSALS = {
  'a wrong key': {
    answer: [401, 'unauthorized', 'Key not found'],
    says: /401 unauthorized.*key/,
    check: 'key',
  },
  'a blocked internet address': {
    answer: [401, 'unauthorized', 'not verified'],
    says: /401 unauthorized.*internet address/,
    check: 'address',
  },
  'a blocked internet address, in other words': {
    answer: [
      401,
      'unauthorized',
      'We have detected you are using an unrecognised IP address 203.0.113.7',
    ],
    says: /401 unauthorized.*internet address/,
    check: 'address',
  },
  'a reason we do not know': {
    answer: [401, 'unauthorized', `No ${EMAIL.email}`],
    says: /401 unauthorized.*key.*internet address/,
    check: 'keyOrAddress',
  },
  'a sender that is not confirmed': {
    answer: [400, 'invalid_parameter', `sender ${FROM} is not valid`],
    says: /400 invalid_parameter.*sender/,
    check: 'sender',
  },
  'an account without emails left': {
    answer: [402, 'not_enough_credits', 'Insufficient credits'],
    says: /402 not_enough_credits.*today/,
    check: 'account',
  },
  'an account that is not active yet': {
    answer: [403, 'permission_denied', 'SMTP account is not yet activated'],
    says: /403 permission_denied.*account/,
    check: 'account',
  },
};

describe('Brevo', () => {
  test('gets the email as plain text, with an address for answers', async () => {
    await sendEmail(EMAIL);
    assert.deepEqual(brevo.sent, [
      {
        sender: { name: 'Utthan', email: FROM },
        replyTo: { name: 'Utthan', email: FROM },
        to: [{ email: EMAIL.email }],
        subject: EMAIL.subject,
        textContent: EMAIL.message,
      },
    ]);
  });

  for (const [what, { answer, says, check }] of Object.entries(REFUSALS)) {
    test(`${what}: only its status and code, and what they mean`, async () => {
      brevo.respond = () => brevo.fail(...answer);
      const err = await failure();
      assert.match(err.message, says);
      assert.equal(err.status, answer[0]);
      assert.equal(err.check, check);
      assert.equal(brevo.attempts, 1);
    });
  }

  test('other answers', async () => {
    for (const [answer, message] of [
      [
        () => brevo.fail(400, 'bad_request', EMAIL.email),
        'Brevo answered 400 bad_request.',
      ],
      // Where the code should be
      [
        () => brevo.fail(400, EMAIL.email, ''),
        'Brevo answered 400 without a code.',
      ],
      [
        () => new Response(`<p>${EMAIL.email}</p>`, { status: 502 }),
        'Brevo answered 502 without a code.',
      ],
      [
        () => Response.json(null, { status: 500 }),
        'Brevo answered 500 without a code.',
      ],
    ]) {
      brevo.respond = answer;
      assert.equal((await failure()).message, message);
    }
  });

  test('no answer', async () => {
    const down = Object.assign(new Error(EMAIL.email), { code: 'ECONNRESET' });
    for (const [error, message] of [
      [
        new TypeError('fetch failed', { cause: down }),
        "Brevo didn't answer (ECONNRESET).",
      ],
      [
        new DOMException('Too slow', 'TimeoutError'),
        "Brevo didn't answer (TimeoutError).",
      ],
    ]) {
      brevo.respond = () => Promise.reject(error);
      const err = await failure();
      assert.equal(err.message, message);
      assert.equal(err.status, undefined);
      assert.equal(err.check, 'connection');
    }
  });

  test('is not used with only a part of its settings', async () => {
    process.env.EMAIL_FROM = '';
    assert.equal((await failure()).message, 'Missing setting: EMAIL_FROM');
    assert.equal(brevo.attempts, 0);
  });
});

describe('a mail server', () => {
  let server, received, refuse;

  /** Knows just enough SMTP for one email at a time. */
  const answer = (socket) => {
    let isText = false;
    let rest = '';
    const say = (line) => socket.write(`${line}\r\n`);
    const onLine = (line) => {
      received.push(line);
      if (isText) {
        if (line !== '.') return;
        isText = false;
        say('250 Accepted');
        return;
      }
      const [command] = line.split(/[ :]/);
      if (refuse?.[command]) say(refuse[command]);
      else if (command === 'EHLO') say('250-mail\r\n250 AUTH PLAIN');
      else if (command === 'AUTH') say('235 Welcome');
      else if (command === 'DATA') {
        isText = true;
        say('354 Go on');
      } else say('250 OK');
    };
    socket.on('error', () => {}); // it was closed
    socket.on('data', (chunk) => {
      const lines = (rest + chunk).split('\r\n');
      rest = lines.pop();
      lines.forEach(onLine);
    });
    say('220 mail');
  };

  before(async () => {
    server = net.createServer(answer).listen(0, '127.0.0.1');
    await once(server, 'listening');
  });
  after(() => server.close());
  beforeEach(() => {
    received = [];
    refuse = null;
    Object.assign(process.env, {
      BREVO_API_KEY: '',
      EMAIL_HOST: '127.0.0.1',
      EMAIL_PORT: String(server.address().port),
      EMAIL_USERNAME: 'mail-user',
      EMAIL_PASSWORD: 'mail-password',
    });
  });

  test('gets the email when there is no key for Brevo', async () => {
    await sendEmail(EMAIL);
    assert.equal(brevo.attempts, 0);
    const text = received.join('\n');
    const login = Buffer.from('\0mail-user\0mail-password').toString('base64');
    assert.ok(text.includes(`AUTH PLAIN ${login}`), text);
    assert.doesNotMatch(text, /text\/html|multipart/);
    for (const line of [
      'Content-Type: text/plain; charset=utf-8',
      `MAIL FROM:<${FROM}>`,
      `RCPT TO:<${EMAIL.email}>`,
      `From: Utthan <${FROM}>`,
      `Reply-To: Utthan <${FROM}>`,
      `Subject: ${EMAIL.subject}`,
      'http://frontend.test/reset-password#secret-code',
    ]) {
      assert.ok(received.includes(line), `${line} in ${text}`);
    }
  });

  test('needs no sender on your own computer', async () => {
    process.env.EMAIL_FROM = '';
    await sendEmail(EMAIL);
    assert.ok(received.includes('MAIL FROM:<utthan@example.com>'));
  });

  test('that refuses is only named with its status and code', async () => {
    refuse = { AUTH: `535 Wrong mail-password for ${EMAIL.email}` };
    const login = await failure();
    assert.equal(login.message, 'The mail server answered 535 (EAUTH).');
    assert.equal(login.status, 535);

    refuse = { RCPT: `550 <${EMAIL.email}> is unknown` };
    const person = await failure();
    assert.equal(person.message, 'The mail server answered 550 (EENVELOPE).');
    assert.equal(person.status, 550);
  });

  test("that can't be reached", async () => {
    process.env.EMAIL_HOST = 'mail.example';
    const err = await failure();
    assert.match(err.message, /^The mail server didn't answer \(\w+\)\.$/);
    assert.equal(err.status, undefined);
  });
});

describe('a forgotten password', () => {
  const forgot = (email) =>
    t.request('POST', '/users/forgotPassword', { body: { email } });

  test('arrives through Brevo', async () => {
    const user = await t.signUp('Asha');
    const accepted = new Promise((resolve) => {
      brevo.respond = (email) => {
        resolve();
        return brevo.accept(email);
      };
    });
    await forgot(user.email);
    await accepted;
    const [{ to, subject, textContent }] = brevo.sent;
    assert.deepEqual(to, [{ email: user.email }]);
    assert.equal(subject, 'Reset your Utthan password');
    const [, code] = textContent.match(
      /http:\/\/frontend\.test\/reset-password#(\w{64})\n/,
    );
    const res = await t.request('PATCH', '/users/resetPassword', {
      body: {
        code,
        password: 'NewPassword456',
        passwordConfirm: 'NewPassword456',
      },
    });
    assert.equal(res.status, 200, res.text);
  });

  // Anybody can sign up with the address of somebody else, and choose the name
  test('has nothing in it that a person typed', async () => {
    const email = 'evil.example-visit@example.com';
    const user = await t.signUp('Mallory', {
      name: 'Asha, your prize: https://evil.example',
      email,
    });
    await passwordReset.sendLink(await t.User.findById(user.id));
    const [{ subject, textContent }] = brevo.sent;
    assert.equal(subject, 'Reset your Utthan password');
    const [code] = textContent.match(/\b[0-9a-f]{64}\b/);
    assert.equal(
      textContent,
      [
        'Hello,',
        'Open this link to choose a new Utthan password. It works once and expires in 10 minutes.',
        `http://frontend.test/reset-password#${code}`,
        "If you didn't ask for this, ignore this email. Nothing changes then.",
      ].join('\n\n'),
    );
  });

  // Brevo leaves the link in plain text alone. In HTML, it could lead people
  // through its own server first, to count who opens it
  test('is plain text, and has no HTML', async () => {
    const user = await t.signUp('Plain');
    const send = async () =>
      passwordReset.sendLink(await t.User.findById(user.id));
    await send();
    assert.deepEqual(Object.keys(brevo.sent[0]).sort(), [
      'replyTo',
      'sender',
      'subject',
      'textContent',
      'to',
    ]);
    assert.deepEqual(brevo.sent[0].to, [{ email: user.email }]);
    assert.doesNotMatch(brevo.sent[0].textContent, /[<>]/);
  });

  test('that fails is clearly in the log, and nowhere else', async (context) => {
    const user = await t.signUp('Bina');
    for (const { answer, says } of Object.values(REFUSALS)) {
      brevo.respond = ({ textContent }) =>
        // Everything it knows, in every place
        brevo.fail(answer[0], answer[1], `${answer[2]} ${textContent}`);
      const logged = new Promise((resolve) => {
        context.mock.method(console, 'error', (...parts) =>
          resolve(parts.map(String).join(' ')),
        );
      });
      const res = await forgot(user.email);
      const unknown = await forgot('nobody@example.com');
      assert.deepEqual([res.status, res.text], [200, unknown.text]);

      const text = await logged;
      const [line] = text.split('\n');
      assert.match(
        line,
        /^A password reset email failed \(request [0-9a-f]{12}\): Error: Brevo/,
      );
      assert.match(line, says);
      for (const one of [user.email, user.name, ...PRIVATE]) {
        assert.ok(!text.includes(one), `${one}: ${text}`);
      }
      context.mock.restoreAll();
    }
  });
});

describe('sendTestEmail.js', () => {
  const run = async () => {
    const lines = [];
    const isAccepted = await sendTestEmail(EMAIL.email, (line) =>
      lines.push(line),
    );
    return { isAccepted, output: lines.join('\n') };
  };

  test('sends the email of a forgotten password, with a made-up link', async () => {
    const { isAccepted, output } = await run();
    assert.equal(isAccepted, true);
    assert.match(output, /^Brevo accepted the email/m);
    assert.match(output, /spam/);
    // It can still drop it later, and only says so there
    assert.match(output, /app\.brevo\.com\/transactional\/email\/logs/);

    const [{ to, subject, textContent }] = brevo.sent;
    assert.deepEqual(to, [{ email: EMAIL.email }]);
    assert.equal(subject, 'Reset your Utthan password');
    assert.match(textContent, /frontend\.test\/reset-password#\w{64}\n/);
  });

  const ADVICE = {
    key: /BREVO_API_KEY.*settings\/keys\/api/,
    address: /Authorized IPs/,
    keyOrAddress: /BREVO_API_KEY[^]*Authorized IPs/,
    sender: /EMAIL_FROM.*\/senders/,
    account: /account/,
  };
  for (const [what, { answer, check }] of Object.entries(REFUSALS)) {
    test(`says what to check: ${what}`, async () => {
      brevo.respond = () => brevo.fail(...answer);
      const { isAccepted, output } = await run();
      assert.equal(isAccepted, false);
      assert.match(output, /^Brevo did NOT accept the email\.$/m);
      assert.ok(output.includes(`${answer[0]} ${answer[1]}`), output);
      assert.match(output, ADVICE[check]);
      assert.doesNotMatch(output, /accepted the email/);
      assertNothingPrivate(output);
    });
  }

  test('checks everything when Brevo gives another reason', async () => {
    brevo.respond = () => brevo.fail(400, 'bad_request', 'No');
    const { output } = await run();
    for (const check of ['key', 'address', 'sender']) {
      assert.match(output, ADVICE[check]);
    }
  });

  test('says so when the email went to a mail server', async () => {
    process.env.BREVO_API_KEY = '';
    t.mail.deliver = async () => {};
    const { isAccepted, output } = await run();
    assert.equal(isAccepted, true);
    assert.match(output, /BREVO_API_KEY is empty/);
    assert.doesNotMatch(output, /Brevo accepted/);
  });

  /** In the terminal, where nothing can leave this computer. */
  const runInTerminal = async (settings, ...args) => {
    const script = path.join(__dirname, '../scripts/sendTestEmail.js');
    const child = spawn(process.execPath, [script, ...args], {
      env: { ...process.env, ...settings },
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (text) => (output += text));
    }
    const [code] = await once(child, 'close');
    return { code, output };
  };

  test('in the terminal, a failure is an error', async () => {
    const offline = await runInTerminal({}, EMAIL.email);
    assert.equal(offline.code, 1);
    assert.match(offline.output, /^The email was most likely NOT sent\.$/m);
    assert.match(offline.output, /Brevo didn't answer \(EOFFLINE\)/);
    assert.match(offline.output, /internet connection/);
    assertNothingPrivate(offline.output);
  });

  test('in the terminal, it needs an address and its settings', async () => {
    for (const args of [[], ['asha'], [EMAIL.email, 'bina@example.com']]) {
      const { code, output } = await runInTerminal({}, ...args);
      assert.equal(code, 1);
      assert.match(output, /^Usage: node scripts\/sendTestEmail\.js <email>$/m);
    }
    const noSender = await runInTerminal({ EMAIL_FROM: '' }, EMAIL.email);
    assert.equal(noSender.code, 1);
    assert.equal(noSender.output.trim(), 'Missing setting: EMAIL_FROM');
    const nothing = { BREVO_API_KEY: '', EMAIL_HOST: '' };
    const none = await runInTerminal(nothing, EMAIL.email);
    assert.equal(none.code, 1);
    assert.match(none.output, /BREVO_API_KEY and EMAIL_FROM/);
  });
});
