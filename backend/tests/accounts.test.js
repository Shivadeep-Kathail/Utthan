const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const t = require('./helpers');

const NEW_PASSWORD = 'NewPassword456';
const newPassword = { password: NEW_PASSWORD, passwordConfirm: NEW_PASSWORD };

const me = (as) => t.request('GET', '/users/me', { as });
const forgot = (email) =>
  t.request('POST', '/users/forgotPassword', { body: { email } });
const reset = (token, body = newPassword) =>
  t.request('PATCH', `/users/resetPassword/${token}`, { body });
const changePassword = (as, body) =>
  t.request('PATCH', '/users/updatePassword', { as, body });

const askForLink = async (email) => {
  t.emails.length = 0;
  const res = await forgot(email);
  assert.equal(res.status, 200, res.text);
  assert.equal(t.emails.length, 1);
  const [link] = t.emails[0].message.match(/https?:\S+/);
  return link;
};
const tokenIn = (link) => link.split('/').at(-1);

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
    assert.match(link, /^http:\/\/frontend\.test\/reset-password\/\w{64}$/);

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
      const res = await t.request('PATCH', `/users/resetPassword/${token}`, {
        ...(body && { body: JSON.parse(body) }),
      });
      assert.equal(res.status, 400, res.text);
      assert.equal(t.readToken(res), undefined);
    }
    assert.equal((await reset(token)).status, 200);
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
    assert.equal(t.emails.length, 0);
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
    assert.equal(t.emails.length, 0);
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
