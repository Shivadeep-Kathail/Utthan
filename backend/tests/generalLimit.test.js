// A file of its own, because this limit counts every request to the API
process.env.RATE_LIMIT_MAX = '3';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

before(() => t.start());
after(t.stop);

test('the limit for all requests answers in JSON, like every error', async () => {
  const user = await t.makeUser();
  for (let i = 0; i < 3; i++) {
    assert.equal((await t.request('GET', '/stats')).status, 200);
  }

  // Everything else counts too, and is refused with or without a login
  for (const [method, path, options] of [
    ['GET', '/stats'],
    ['GET', '/users/me', { as: user }],
    ['POST', '/users/login', { body: { email: 'a@example.com' } }],
    ['GET', '/nothing-here'],
  ]) {
    const res = await t.request(method, path, options);
    t.assertRefused(
      res,
      'Too many requests. Please wait 15 minutes and try again.',
    );
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  }

  // Not these: the hosting service asks all the time, and a payment that
  // Razorpay reports must always be heard
  assert.equal((await t.request('GET', '/health')).status, 200);
  const event = await t.sendWebhook('{"event":"settlement.processed"}');
  assert.equal(event.status, 200);
});
