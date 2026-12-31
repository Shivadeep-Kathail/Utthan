process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.AI_RATE_LIMIT_MAX = '2';
process.env.CONTACT_RATE_LIMIT_MAX = '3';
process.env.ADDRESS_RATE_LIMIT_MAX = '3';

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
  // Showing the button still works
  assert.equal((await t.request('GET', '/users/google')).status, 200);
});

test('signup and forgot password count every attempt', async () => {
  // The signups above were the first two of three
  const signUps = await statuses(2, (i) =>
    t.request('POST', '/users/signup', {
      body: {
        name: 'Many',
        email: `many${i}@example.com`,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      },
    }),
  );
  assert.deepEqual(signUps, [201, 429]);

  const resets = await statuses(4, () =>
    t.request('POST', '/users/forgotPassword', {
      body: { email: 'nobody@example.com' },
    }),
  );
  assert.deepEqual(resets, [200, 200, 200, 429]);
});

test('offers: only visitors, and only what the AI answered', async () => {
  const user = await t.makeUser();
  const read = (as, text = '10 blankets') =>
    t.request('POST', '/offers/read', { as, body: { text, lng: 79, lat: 21 } });

  // Refused before the AI was asked
  assert.deepEqual(await statuses(3, () => read(null, '')), [400, 400, 400]);
  assert.deepEqual(await statuses(3, () => read()), [200, 200, 429]);
  const blocked = await read();
  assert.match(
    blocked.json.message,
    /Log in to go on, or choose from the list/,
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
  const blocked = await open(one);
  assert.match(blocked.json.message, /wait 15 minutes/);
  assert.doesNotMatch(blocked.text, /9876543210/);

  assert.equal((await open(other)).status, 200);
  // The page of the campaign still opens
  const page = await t.request('GET', `/campaign/${slug}`, { as: one });
  assert.equal(page.status, 200);
});

test('address searches: also the ones that were answered before', async () => {
  const search = () =>
    t.request('POST', '/places/search', { body: { text: 'Nagpur' } });
  assert.deepEqual(await statuses(4, search), [200, 200, 200, 429]);
  assert.match((await search()).json.message, /wait 15 minutes/);
  // Campaigns near a place that is known already can still be found
  const near = await t.request('POST', '/campaign/nearby', {
    body: { lng: 79, lat: 21 },
  });
  assert.equal(near.status, 200, near.text);
});
