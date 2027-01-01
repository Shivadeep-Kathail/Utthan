process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.AI_RATE_LIMIT_MAX = '2';
process.env.CONTACT_RATE_LIMIT_MAX = '3';
process.env.ADDRESS_RATE_LIMIT_MAX = '3';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

before(() => t.start());
after(t.stop);

const TOO_MANY = 'Too many attempts. Please wait 15 minutes and try again.';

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
  // Also stops the right password
  t.assertRefused(await t.login(email), TOO_MANY);

  // There is no proxy here, so this can only be made up
  const madeUp = await t.request('POST', '/users/login', {
    headers: { 'X-Forwarded-For': '1.2.3.4' },
    body: { email, password: t.PASSWORD },
  });
  assert.equal(madeUp.status, 429);
});

test('Google login: only failed attempts count', async () => {
  const { email } = await t.signUp('Parul');
  const credential = t.google.signLogin({ sub: 'parul', email });
  const connect = (password) =>
    t.request('POST', '/users/google', { body: { credential, password } });

  assert.deepEqual(
    await statuses(4, () => connect('wrong-password')),
    [403, 403, 403, 429],
  );
  t.assertRefused(await connect(t.PASSWORD), TOO_MANY);
  // Showing the button still works
  assert.equal((await t.request('GET', '/users/google')).status, 200);
});

test('deleting an account: only failed attempts count', async () => {
  const user = await t.makeUser();
  const googleUser = await t.makeUser('user', { password: undefined });
  const guess = (password) => t.deleteMe(user, { password });
  assert.equal((await t.deleteMe(await t.makeUser())).status, 204);

  assert.deepEqual(
    await statuses(4, () => guess('wrong-password')),
    [403, 403, 403, 429],
  );
  t.assertRefused(await guess(t.PASSWORD), TOO_MANY);
  // The same limit for who types an email address
  const { email } = googleUser;
  t.assertRefused(await t.deleteMe(googleUser, { email }), TOO_MANY);
  // The account is still there, and nothing else is refused
  const me = await t.request('GET', '/users/me', { as: user });
  assert.equal(me.status, 200, me.text);
});

test('signup and forgot password count every attempt', async () => {
  // The signups above were the first two of three
  const signUp = (i) =>
    t.request('POST', '/users/signup', {
      body: {
        name: 'Many',
        email: `many${i}@example.com`,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      },
    });
  assert.deepEqual(await statuses(2, signUp), [201, 429]);
  t.assertRefused(await signUp(2), TOO_MANY);

  const askForReset = () =>
    t.request('POST', '/users/forgotPassword', {
      body: { email: 'nobody@example.com' },
    });
  assert.deepEqual(await statuses(4, askForReset), [200, 200, 200, 429]);
  t.assertRefused(await askForReset(), TOO_MANY);
});

test('offers: only visitors, and only what the AI answered', async () => {
  const user = await t.makeUser();
  const read = (as, text = '10 blankets') =>
    t.request('POST', '/offers/read', { as, body: { text, lng: 79, lat: 21 } });

  // Refused before the AI was asked
  assert.deepEqual(await statuses(3, () => read(null, '')), [400, 400, 400]);
  assert.deepEqual(await statuses(3, () => read()), [200, 200, 429]);
  t.assertRefused(
    await read(),
    'You have asked a few times in a row. Log in to go on, or choose from the list.',
  );

  // A login that isn't valid doesn't help, a real one does
  assert.equal((await read({ token: 'made-up' })).status, 429);
  assert.deepEqual(await statuses(4, () => read(user)), [200, 200, 200, 200]);
  // Choosing from the list always works
  const matches = await t.request('POST', '/offers/matches', {
    body: { lng: 79, lat: 21 },
  });
  assert.equal(matches.status, 200, matches.text);
});

test('contact details: each person has a limit of their own', async () => {
  const [creator, one, other] = await Promise.all([
    t.makeUser(),
    t.makeUser(),
    t.makeUser(),
  ]);
  const { slug } = await t.makeCampaign(creator, {
    contactPhone: '9876543210',
  });
  const open = (as) => t.request('GET', `/campaign/${slug}/contact`, { as });

  // Refused before it is counted
  assert.deepEqual(await statuses(4, () => open()), [401, 401, 401, 401]);
  assert.deepEqual(await statuses(4, () => open(one)), [200, 200, 200, 429]);
  t.assertRefused(
    await open(one),
    'You have opened many contact details. Please wait 15 minutes and try again.',
  );

  assert.equal((await open(other)).status, 200);
  // The page of the campaign still opens
  const page = await t.request('GET', `/campaign/${slug}`, { as: one });
  assert.equal(page.status, 200);
});

test('address searches: also the ones that were answered before', async () => {
  const search = () =>
    t.request('POST', '/places/search', { body: { text: 'Nagpur' } });
  assert.deepEqual(await statuses(4, search), [200, 200, 200, 429]);
  t.assertRefused(
    await search(),
    'You have searched for many places. Please wait 15 minutes and try again.',
  );
  // Campaigns near a place that is known already can still be found
  const near = await t.request('POST', '/campaign/nearby', {
    body: { lng: 79, lat: 21 },
  });
  assert.equal(near.status, 200, near.text);
});
