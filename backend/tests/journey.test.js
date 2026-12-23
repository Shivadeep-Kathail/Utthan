/**
 * The main things people do on Utthan, from signing up to finishing a
 * campaign, through the same API calls the website makes.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const t = require('./helpers');

let creator, supporter, moderator;

const signUp = async (name) => {
  const res = await t.request('POST', '/users/signup', {
    body: {
      name,
      email: `${name.toLowerCase()}@example.com`,
      password: 'Password123',
      passwordConfirm: 'Password123',
      role: 'admin',
    },
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.data.user.role, 'user');
  const [, token] = res.headers.get('set-cookie').match(/jwt=([^;]+)/);
  return { id: res.data.user._id, token };
};

const createAndApprove = async (fields) => {
  const created = await t.request('POST', '/campaign', {
    as: creator,
    body: t.campaignBody(fields),
  });
  assert.equal(created.status, 201, created.text);
  const { _id, slug } = created.data.campaign;
  const approved = await t.request('PATCH', `/admin/campaigns/${_id}/approve`, {
    as: moderator,
  });
  assert.equal(approved.status, 200, approved.text);
  return { _id, slug };
};

const createOrder = async (campaign, amount) => {
  const res = await t.request('POST', '/payments/create-order', {
    as: supporter,
    body: { campaign: campaign._id, amount },
  });
  assert.equal(res.status, 201, res.text);
  return res.data.order;
};

const sign = (secret, text) =>
  crypto.createHmac('sha256', secret).update(text).digest('hex');

/** The website confirms the payment. */
const verify = (order) => {
  const payment = `pay_${order.id}`;
  return t.request('POST', '/payments/verify-payment', {
    as: supporter,
    body: {
      order_id: order.id,
      payment_id: payment,
      signature: sign(
        process.env.RAZORPAY_KEY_SECRET,
        `${order.id}|${payment}`,
      ),
    },
  });
};

/** Razorpay confirms the payment. */
const webhook = (order) => {
  const body = {
    event: 'payment.captured',
    payload: {
      payment: { entity: { id: `pay_${order.id}`, order_id: order.id } },
    },
  };
  return t.request('POST', '/webhooks/razorpay', {
    body,
    headers: {
      'X-Razorpay-Signature': sign(
        process.env.RAZORPAY_WEBHOOK_SECRET,
        JSON.stringify(body),
      ),
    },
  });
};

before(async () => {
  await t.start();
  moderator = await t.makeUser('moderator');
  [creator, supporter] = await Promise.all([
    signUp('Creator'),
    signUp('Supporter'),
  ]);
});
after(t.stop);

test('fundraising: donate, then reach the goal and close', async () => {
  const campaign = await createAndApprove({ amountNeeded: 100 });
  assert.equal((await verify(await createOrder(campaign, 40))).status, 200);
  let saved = await t.Campaign.findById(campaign._id);
  assert.deepEqual([saved.amountRaised, saved.status], [40, 'active']);

  assert.equal((await webhook(await createOrder(campaign, 60))).status, 200);
  saved = await t.Campaign.findById(campaign._id);
  assert.deepEqual([saved.amountRaised, saved.status], [100, 'closed']);
});

test('participation: join and leave', async () => {
  const campaign = await createAndApprove({ type: 'participation' });
  const path = `/campaign/${campaign.slug}`;
  const joined = await t.request('POST', `${path}/join`, { as: supporter });
  assert.equal(joined.status, 201, joined.text);
  assert.equal((await t.Campaign.findById(campaign._id)).participantCount, 1);
  const left = await t.request('DELETE', `${path}/leave`, { as: supporter });
  assert.equal(left.status, 200, left.text);
  assert.equal((await t.Campaign.findById(campaign._id)).participantCount, 0);
});

test('goods: pledge and collect', async () => {
  const campaign = await createAndApprove({ type: 'goods-donation' });
  const pledge = await t.request(
    'POST',
    `/goods-donations/campaigns/${campaign.slug}`,
    {
      as: supporter,
      body: {
        address: '12 Main Road, Nagpur',
        items: [{ item: 'Rice', quantity: 4 }],
        preferredCollectionDate: new Date(Date.now() + 7 * 86400000),
      },
    },
  );
  assert.equal(pledge.status, 201, pledge.text);
  const { _id } = Object.values(pledge.data)[0];
  const collected = await t.request(
    'PATCH',
    `/goods-donations/${_id}/collect`,
    {
      as: creator,
    },
  );
  assert.equal(collected.status, 200, collected.text);
  assert.equal((await t.Campaign.findById(campaign._id)).items[0].received, 4);
});

describe('a payment that finishes after the campaign was hidden', () => {
  for (const [name, confirm] of [
    ['website', verify],
    ['webhook', webhook],
  ]) {
    for (const status of ['pending', 'flagged', 'rejected']) {
      test(`${name}: counts the money, but a ${status} campaign stays hidden`, async () => {
        const campaign = await createAndApprove({ amountNeeded: 100 });
        const order = await createOrder(campaign, 100);
        await t.Campaign.updateOne({ _id: campaign._id }, { status });
        assert.equal((await confirm(order)).status, 200);
        const saved = await t.Campaign.findById(campaign._id);
        assert.deepEqual([saved.amountRaised, saved.status], [100, status]);
      });
    }
  }
});
