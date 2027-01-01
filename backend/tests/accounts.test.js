const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const t = require('./helpers');
const passwordReset = require('../services/passwordReset');
const { EMAIL_END } = require('../utils/demoAccounts');

const NEW_PASSWORD = 'NewPassword456';
const newPassword = { password: NEW_PASSWORD, passwordConfirm: NEW_PASSWORD };

const me = (as) => t.request('GET', '/users/me', { as });
const forgot = (email) =>
  t.request('POST', '/users/forgotPassword', { body: { email } });
const reset = (code, body = newPassword) =>
  t.request('PATCH', '/users/resetPassword', { body: { code, ...body } });
const changePassword = (as, body) =>
  t.request('PATCH', '/users/updatePassword', { as, body });

const askForLink = async (email) => {
  t.emails.length = 0;
  const res = await forgot(email);
  assert.equal(res.status, 200, res.text);
  const { message } = await t.emailTo(email);
  assert.equal(t.emails.length, 1);
  const [link] = message.match(/https?:\S+/);
  return link;
};
const tokenIn = (link) => new URL(link).hash.slice(1);

/** As if the reset emails to this account were sent so much earlier. */
const letPass = async ({ id }, time) => {
  const user = await t.User.findById(id).select('+passwordResetEmails');
  await t.User.updateOne(
    { _id: id },
    {
      passwordResetEmails: (user.passwordResetEmails ?? []).map(
        (sentAt) => new Date(sentAt - time),
      ),
    },
  );
};
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** No email was sent, and none is still on its way. */
const expectNoEmail = async () => {
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(t.emails.length, 0);
};

before(() => t.start());
after(t.stop);

describe('changing the password', () => {
  test('ends every other session, and keeps this one', async () => {
    const user = await t.signUp('Asha');
    // A second browser, logged in only a moment before the change
    const other = { token: t.readToken(await t.login(user.email)) };
    assert.equal((await me(other)).status, 200);

    const res = await changePassword(user, {
      passwordCurrent: t.PASSWORD,
      ...newPassword,
    });
    assert.equal(res.status, 200, res.text);

    assert.equal((await me(user)).status, 401);
    assert.equal((await me(other)).status, 401);
    assert.equal((await me({ token: t.readToken(res) })).status, 200);
    assert.equal((await t.login(user.email)).status, 401);
    assert.equal((await t.login(user.email, NEW_PASSWORD)).status, 200);
  });

  test('a wrong or missing current password is not a session error', async () => {
    const user = await t.signUp('Bina');
    const wrong = await changePassword(user, {
      passwordCurrent: 'wrong-password',
      ...newPassword,
    });
    assert.equal(wrong.status, 403, wrong.text);
    for (const body of [undefined, {}, newPassword, { passwordCurrent: {} }]) {
      assert.equal((await changePassword(user, body)).status, 400);
    }
    const noNew = await changePassword(user, { passwordCurrent: t.PASSWORD });
    assert.equal(noNew.status, 400, noNew.text);
    assert.equal((await t.login(user.email)).status, 200);
  });
});

describe('resetting the password', () => {
  test('the emailed link opens the website and works once', async () => {
    const user = await t.signUp('Chitra');
    const link = await askForLink(user.email);
    assert.match(link, /^http:\/\/frontend\.test\/reset-password#\w{64}$/);

    const res = await reset(tokenIn(link));
    assert.equal(res.status, 200, res.text);
    assert.equal((await me({ token: t.readToken(res) })).status, 200);
    assert.equal((await me(user)).status, 401, 'old session still works');
    assert.equal((await t.login(user.email, NEW_PASSWORD)).status, 200);
    assert.equal((await reset(tokenIn(link))).status, 400);
  });

  test('works once even when used twice at the same moment', async () => {
    const user = await t.signUp('Divya');
    const token = tokenIn(await askForLink(user.email));
    const results = await Promise.all([reset(token), reset(token)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  });

  test('without a new password, changes nothing and keeps the link', async () => {
    const user = await t.signUp('Esha');
    const token = tokenIn(await askForLink(user.email));
    for (const body of ['{}', '{"passwordConfirm":"NewPassword456"}', '']) {
      const res = await t.request('PATCH', '/users/resetPassword', {
        ...(body && { body: { code: token, ...JSON.parse(body) } }),
      });
      assert.equal(res.status, 400, res.text);
      assert.equal(t.readToken(res), undefined);
    }
    assert.equal((await reset(token)).status, 200);
  });

  test('without the code, or with it in the address, nothing works', async () => {
    const user = await t.signUp('Falak');
    const code = tokenIn(await askForLink(user.email));
    for (const wrong of [undefined, null, '', 'x', 5, { $ne: 1 }, [code]]) {
      const res = await reset(wrong);
      assert.equal(res.status, 400, JSON.stringify(wrong));
      assert.equal(t.readToken(res), undefined);
    }
    // Any server on the way could write that one down
    for (const address of [`/${code}`, `?code=${code}`]) {
      const path = `/users/resetPassword${address}`;
      const res = await t.request('PATCH', path, { body: newPassword });
      assert.ok([400, 401, 404].includes(res.status), res.text);
      assert.equal(t.readToken(res), undefined);
    }
    assert.equal((await reset(code)).status, 200);
  });

  test('an expired link is refused', async () => {
    const user = await t.signUp('Farah');
    const token = tokenIn(await askForLink(user.email));
    await t.User.updateOne(
      { _id: user.id },
      { passwordResetTokenExpiry: new Date(Date.now() - 1000) },
    );
    assert.equal((await reset(token)).status, 400);
  });

  test('an unknown or missing address gets no email', async () => {
    t.emails.length = 0;
    const unknown = await forgot('nobody@example.com');
    assert.equal(unknown.status, 200);
    assert.equal((await forgot(undefined)).status, 400);
    const noBody = await t.request('POST', '/users/forgotPassword');
    assert.equal(noBody.status, 400);
    await expectNoEmail();
  });

  // Otherwise anyone could find out who has an account
  test('answers the same for everyone when emails cannot be sent', async (ctx) => {
    const user = await t.signUp('Falguni');
    const errors = ctx.mock.method(console, 'error', () => {});
    const { deliver } = t.mail;
    const noAnswer = new Promise(() => {});
    try {
      for (const broken of [
        () => Promise.reject(new Error('The mail server is down')),
        () => noAnswer,
      ]) {
        await letPass(user, MINUTE);
        const attempt = new Promise((resolve) => {
          t.mail.deliver = () => {
            resolve();
            return broken();
          };
        });
        const known = await Promise.race([
          forgot(user.email),
          new Promise((resolve) => setTimeout(resolve, 2000, 'still waiting')),
        ]);
        const unknown = await forgot('nobody@example.com');
        assert.equal(known.status, 200, known.text ?? known);
        assert.deepEqual(
          [known.status, known.text],
          [unknown.status, unknown.text],
        );
        await attempt; // it is made after the answer
      }
    } finally {
      t.mail.deliver = deliver;
    }
    assert.match(
      errors.mock.calls[0].arguments.join(' '),
      /mail server is down/,
    );

    // The person can simply ask again
    await letPass(user, MINUTE);
    assert.equal(
      (await reset(tokenIn(await askForLink(user.email)))).status,
      200,
    );
  });
});

describe('how many reset emails one account gets', () => {
  /** What the website gets, apart from when it was sent. */
  const answerOf = ({ status, text, headers }) => {
    const { date, 'x-request-id': id, ...rest } = Object.fromEntries(headers);
    assert.ok(date);
    assert.match(id, /^[0-9a-f]{12}$/); // different for each, and random
    // Counts down for each visitor, and has nothing to do with the account
    const isLimit = ([name]) => name.includes('ratelimit');
    const others = Object.entries(rest).filter((one) => !isLimit(one));
    return { status, text, headers: Object.fromEntries(others) };
  };
  /** The same as a request, but it is over when the email is sent. */
  const sendLink = async ({ id }) =>
    passwordReset.sendLink(await t.User.findById(id));
  const emailsFor = async (work) => {
    t.emails.length = 0;
    await work();
    return t.emails.length;
  };

  test('one a minute, with the same answer and a link that still works', async () => {
    const user = await t.signUp('Gauri');
    const link = await askForLink(user.email);
    t.emails.length = 0;

    const again = await forgot(user.email.toUpperCase());
    assert.deepEqual(
      answerOf(again),
      answerOf(await forgot('nobody@example.com')),
    );
    await expectNoEmail();
    await letPass(user, MINUTE - 5 * SECOND);
    assert.equal(await emailsFor(() => sendLink(user)), 0);

    // Otherwise anybody could make the link useless by asking again
    assert.equal((await reset(tokenIn(link))).status, 200);
    await letPass(user, 5 * SECOND);
    assert.equal(await emailsFor(() => sendLink(user)), 1);
  });

  test('five a day, and the next one a day after the first', async () => {
    const user = await t.signUp('Hansa');
    const counts = [];
    // At 0, 1, 2 … 7 hours
    for (let hour = 0; hour < 8; hour += 1) {
      counts.push(await emailsFor(() => sendLink(user)));
      await letPass(user, HOUR);
    }
    assert.deepEqual(counts, [1, 1, 1, 1, 1, 0, 0, 0]);

    await letPass(user, 16 * HOUR - MINUTE); // one minute less than a day
    assert.equal(await emailsFor(() => sendLink(user)), 0);
    await letPass(user, MINUTE);
    assert.equal(await emailsFor(() => sendLink(user)), 1);
    // The second one is only 23 hours old
    await letPass(user, MINUTE);
    assert.equal(await emailsFor(() => sendLink(user)), 0);
  });

  test('also when it is asked for many times at the same moment', async () => {
    const user = await t.signUp('Indira');
    const many = (work) => Promise.all(Array.from({ length: 20 }, work));
    assert.equal(await emailsFor(() => many(() => sendLink(user))), 1);

    // Four were sent, so there is one left today
    for (let i = 0; i < 3; i += 1) {
      await letPass(user, MINUTE);
      await sendLink(user);
    }
    await letPass(user, MINUTE);
    const answers = [];
    const sent = await emailsFor(async () => {
      answers.push(...(await many(() => forgot(user.email))));
      await t.emailTo(user.email);
    });
    assert.equal(sent, 1);
    const [first, ...others] = answers.map(answerOf);
    for (const other of others) assert.deepEqual(other, first);
    await letPass(user, MINUTE);
    assert.equal(await emailsFor(() => many(() => sendLink(user))), 0);
  });

  test('every account has its own', async () => {
    const [one, other] = [await t.signUp('Janaki'), await t.signUp('Kamala')];
    await askForLink(one.email);
    await askForLink(other.email);
  });

  test('one that was refused is not counted, one without an answer is', async (ctx) => {
    ctx.mock.method(console, 'error', () => {});
    const user = await t.signUp('Lopa');
    const { deliver } = t.mail;
    const failWith = async (err) => {
      t.mail.deliver = () => Promise.reject(err);
      await sendLink(user);
      t.mail.deliver = deliver;
    };
    for (let i = 0; i < 6; i += 1) {
      await failWith(Object.assign(new Error('Refused'), { status: 401 }));
    }
    assert.equal(await emailsFor(() => sendLink(user)), 1);

    // It may be on its way
    await letPass(user, MINUTE);
    await failWith(new Error('No answer'));
    assert.equal(await emailsFor(() => sendLink(user)), 0);
  });

  test('a closed account gets none', async () => {
    const user = await t.signUp('Madhu');
    const before = await t.User.findById(user.id);
    await t.User.updateOne({ _id: user.id }, { isDeleted: true });
    assert.equal(await emailsFor(() => passwordReset.sendLink(before)), 0);
  });

  test('a demo account gets none, and nobody can tell', async () => {
    const email = `nobody.real${EMAIL_END}`;
    const user = await t.User.create({
      name: 'Nobody Real',
      email,
      password: t.PASSWORD,
      passwordConfirm: t.PASSWORD,
    });
    t.emails.length = 0;
    assert.deepEqual(
      answerOf(await forgot(email)),
      answerOf(await forgot('nobody@example.com')),
    );
    await expectNoEmail();
    const { passwordResetToken } = await t.User.findById(user.id).select(
      '+passwordResetToken',
    );
    assert.equal(passwordResetToken, undefined);
    // Only the whole ending counts
    const real = await t.User.create({
      name: 'Somebody Real',
      email: 'demo.example.com@example.org',
      password: t.PASSWORD,
      passwordConfirm: t.PASSWORD,
    });
    assert.equal(await emailsFor(() => sendLink(real)), 1);
  });
});

describe('passwords longer than can be checked', () => {
  // Only the first 72 bytes count: 72 English letters, or 24 Hindi ones
  const both = (password) => ({ password, passwordConfirm: password });
  const LONGEST = 'क'.repeat(24);
  const TOO_LONG = `${LONGEST}1`;

  test('are refused when they are chosen', async () => {
    const tooLong = (res) => {
      assert.equal(res.status, 400, res.text);
      assert.match(res.json.message, /too long/);
    };
    const body = { name: 'Leela', email: 'long@example.com' };
    for (const password of [TOO_LONG, 'x'.repeat(73)]) {
      tooLong(
        await t.request('POST', '/users/signup', {
          body: { ...body, ...both(password) },
        }),
      );
    }

    const user = await t.signUp('Leela', both(LONGEST));
    assert.equal((await t.login(user.email, LONGEST)).status, 200);
    tooLong(
      await changePassword(user, {
        passwordCurrent: LONGEST,
        ...both(TOO_LONG),
      }),
    );
    const token = tokenIn(await askForLink(user.email));
    tooLong(await reset(token, both(TOO_LONG)));
    assert.equal((await t.login(user.email, LONGEST)).status, 200);
  });

  test('of older accounts still work, and can be replaced', async () => {
    const user = await t.signUp('Lalita');
    const { password } = await t.User.findById(
      (await t.signUp('Lalit', both(LONGEST))).id,
    ).select('+password');
    await t.User.updateOne({ _id: user.id }, { password });

    const older = await t.login(user.email, TOO_LONG);
    assert.equal(older.status, 200, older.text);
    const res = await changePassword(
      { token: t.readToken(older) },
      { passwordCurrent: TOO_LONG, ...newPassword },
    );
    assert.equal(res.status, 200, res.text);
  });
});

describe('deleted accounts', () => {
  test('cannot log in, reset their password or use an old session', async () => {
    const user = await t.signUp('Gita');
    const link = await askForLink(user.email);
    const res = await t.request('DELETE', '/users/deleteMe', { as: user });
    assert.equal(res.status, 204);

    const refused = await t.login(user.email);
    const wrong = await t.login(user.email, 'wrong-password');
    assert.equal(refused.status, 401);
    assert.equal(refused.json.message, wrong.json.message);
    assert.equal(t.readToken(refused), undefined);

    assert.equal((await me(user)).status, 401);
    assert.equal((await reset(tokenIn(link))).status, 400);
    t.emails.length = 0;
    assert.equal((await forgot(user.email)).status, 200);
    await expectNoEmail();
  });

  test('their live campaigns are flagged for review', async () => {
    const user = await t.signUp('Hema');
    const [live, waiting] = await Promise.all([
      t.makeCampaign(user, { title: 'A live campaign of mine' }),
      t.makeCampaign(user, {
        title: 'A pending campaign of mine',
        status: 'pending',
      }),
    ]);
    await t.request('DELETE', '/users/deleteMe', { as: user });
    const saved = await t.Campaign.findById(live._id).select(
      '+moderationHistory',
    );
    assert.equal(saved.status, 'flagged');
    assert.match(saved.moderationHistory.at(-1).reason, /account/);
    assert.equal((await t.Campaign.findById(waiting._id)).status, 'pending');
  });
});

describe('responses', () => {
  test('never contain a token or a password field', async () => {
    const PRIVATE = /password|"token"|resetToken|adminLock|campaignLock/i;
    const email = 'indu@example.com';
    const signup = await t.request('POST', '/users/signup', {
      body: {
        name: 'Indu',
        email,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      },
    });
    const as = { token: t.readToken(signup) };
    const loggedIn = await t.login(email);
    const token = tokenIn(await askForLink(email));
    const mine = await me(as);
    const updated = await t.request('PATCH', '/users/updateMe', {
      as,
      body: { name: 'Indu B' },
    });
    const wasReset = await reset(token);
    const changed = await changePassword(
      { token: t.readToken(wasReset) },
      {
        passwordCurrent: NEW_PASSWORD,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      },
    );
    for (const res of [signup, loggedIn, mine, updated, wasReset, changed]) {
      assert.ok(res.status < 300, res.text);
      assert.equal(res.data.user.email, email);
      assert.doesNotMatch(res.text, PRIVATE);
    }
  });
});

describe('accounts older than the isDeleted field', () => {
  test('can log in, and count as active', async () => {
    const user = await t.signUp('Old');
    await t.User.collection.updateOne(
      { email: user.email },
      { $unset: { isDeleted: 1 }, $set: { role: 'admin' } },
    );
    assert.equal((await t.login(user.email)).status, 200);
    const list = await t.request('GET', '/admin/users?state=active', {
      as: user,
    });
    assert.ok(list.data.users.some((u) => u.email === user.email));
    const only = await t.request('DELETE', '/users/deleteMe', { as: user });
    assert.equal(only.status, 409, only.text);
    await askForLink(user.email);
  });
});

describe('invalid requests', () => {
  test('get a 400, not a server error', async () => {
    const user = await t.signUp('Jaya');
    for (const [method, path, body] of [
      ['POST', '/users/signup', undefined],
      ['POST', '/users/login', undefined],
      ['POST', '/users/login', { email: user.email, password: { a: 1 } }],
      ['POST', '/users/login', { email: { a: 1 }, password: 'x' }],
      ['POST', '/users/forgotPassword', { email: ['a'] }],
    ]) {
      const res = await t.request(method, path, { body });
      assert.equal(res.status, 400, `${path}: ${res.text}`);
    }
    const res = await t.request('PATCH', '/users/updateMe', { as: user });
    assert.equal(res.status, 422, res.text);
  });

  test('have the same status in development mode', async () => {
    const user = await t.signUp('Kavya');
    const expired = {
      token: jwt.sign({ id: user.id, exp: 1 }, process.env.JWT_SECRET_KEY),
    };
    process.env.NODE_ENV = 'development';
    try {
      assert.equal((await me(expired)).status, 401);
      assert.equal((await me({ token: 'nonsense' })).status, 401);
      const duplicate = await t.request('POST', '/users/signup', {
        body: {
          name: 'Kavya',
          email: user.email,
          password: t.PASSWORD,
          passwordConfirm: t.PASSWORD,
        },
      });
      assert.equal(duplicate.status, 400);
      assert.match(duplicate.json.message, /^Duplicate field value/);
      assert.ok(duplicate.json.stack);
      assert.doesNotMatch(duplicate.text, new RegExp(t.PASSWORD));
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});

describe('profile', () => {
  test('a phone number can be added, changed and removed', async () => {
    const user = await t.signUp('Lata');
    const save = (body) =>
      t.request('PATCH', '/users/updateMe', { as: user, body });
    assert.equal((await save({ phone: 9876543210 })).status, 200);
    assert.equal((await save({ phone: 12345 })).status, 400);
    const removed = await save({ name: 'Lata', phone: null });
    assert.equal(removed.status, 200, removed.text);
    assert.equal(removed.data.user.phone, undefined);
    assert.equal((await me(user)).data.user.phone, undefined);
  });

  test('the role cannot be changed', async () => {
    const user = await t.signUp('Mira');
    const res = await t.request('PATCH', '/users/updateMe', {
      as: user,
      body: { name: 'Mira', role: 'admin', isDeleted: true },
    });
    assert.equal(res.data.user.role, 'user');
    assert.equal((await me(user)).status, 200);
  });
});
