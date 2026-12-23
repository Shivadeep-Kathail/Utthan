process.env.AUTH_RATE_LIMIT_MAX = '3';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

before(() => t.start());
after(t.stop);

const statuses = async (count, send) => {
  const result = [];
  for (let i = 0; i < count; i++) result.push((await send(i)).status);
  return result;
};

test('login: only failed attempts count', async () => {
  const { email } = await t.signUp('Priya');
  assert.deepEqual(
    await statuses(5, () => t.login(email)),
    [200, 200, 200, 200, 200],
  );
  assert.deepEqual(
    await statuses(4, () => t.login(email, 'wrong-password')),
    [401, 401, 401, 429],
  );
  const blocked = await t.login(email);
  assert.equal(blocked.status, 429, 'also stops the right password');
  assert.equal(blocked.json.status, 'fail');
  assert.match(blocked.json.message, /Too many attempts/);
});

test('signup and forgot password count every attempt', async () => {
  // The signup above was the first of three
  const signUps = await statuses(3, (i) =>
    t.request('POST', '/users/signup', {
      body: {
        name: 'Many',
        email: `many${i}@example.com`,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      },
    }),
  );
  assert.deepEqual(signUps, [201, 201, 429]);

  const resets = await statuses(4, () =>
    t.request('POST', '/users/forgotPassword', {
      body: { email: 'nobody@example.com' },
    }),
  );
  assert.deepEqual(resets, [200, 200, 200, 429]);
});
