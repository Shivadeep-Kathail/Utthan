const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

let creator, donor, admin;

before(async () => {
  await t.start();
  [creator, donor, admin] = await Promise.all([
    t.makeUser('user', { name: 'Creator' }),
    t.makeUser('user', { name: 'Donor' }),
    t.makeUser('admin'),
  ]);
});
after(t.stop);

const campaignState = async (campaign) => {
  const saved = await t.Campaign.findById(campaign._id);
  return [saved.amountRaised, saved.status];
};
const donationFor = (order) =>
  t.Donation.findOne({ razorpayOrderId: order.id });
const newOrder = async (campaign, amount, as = donor) => {
  const res = await t.createOrder(as, campaign, amount);
  assert.equal(res.status, 201, res.text);
  return res.data.order;
};

describe('every payment is counted exactly once', () => {
  test('50 donations confirmed by the website and Razorpay at the same moment', async () => {
    const campaign = await t.makeCampaign(creator);
    const orders = await Promise.all(
      Array.from({ length: 50 }, () => newOrder(campaign, 1)),
    );
    const results = await Promise.all(
      orders.flatMap((order) => [
        t.verifyPayment(donor, order),
        t.paymentEvent('captured', order),
      ]),
    );
    assert.deepEqual([...new Set(results.map((r) => r.status))], [200]);
    assert.deepEqual(await campaignState(campaign), [50, 'active']);
    assert.equal(
      await t.Donation.countDocuments({
        campaign: campaign._id,
        status: 'captured',
      }),
      50,
    );
  });

  test('the same confirmation sent again changes nothing', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 10);
    for (let i = 0; i < 3; i++) {
      assert.equal((await t.verifyPayment(donor, order)).status, 200);
      assert.equal((await t.paymentEvent('captured', order)).status, 200);
    }
    assert.deepEqual(await campaignState(campaign), [10, 'active']);
  });

  test('a failed attempt, then a successful one on the same order', async () => {
    const campaign = await t.makeCampaign(creator);
    for (const confirm of [
      (order) => t.paymentEvent('captured', order, { id: `retry_${order.id}` }),
      (order) => t.verifyPayment(donor, order, `retry_${order.id}`),
    ]) {
      const before = (await campaignState(campaign))[0];
      const order = await newOrder(campaign, 25);
      await t.paymentEvent('failed', order, {
        error_description: 'Payment failed',
      });
      let donation = await donationFor(order);
      assert.equal(donation.status, 'failed');
      assert.equal(donation.failureReason, 'Payment failed');

      assert.equal((await confirm(order)).status, 200);
      donation = await donationFor(order);
      assert.equal(donation.status, 'captured');
      assert.equal(donation.razorpayPaymentId, `retry_${order.id}`);
      assert.equal(donation.failureReason, undefined);
      assert.ok(donation.paidAt);
      assert.equal((await campaignState(campaign))[0], before + 25);
    }
  });

  test('a late failure never undoes a payment', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 30);
    await t.paymentEvent('captured', order);
    const late = await t.paymentEvent('failed', order, { id: 'pay_older' });
    assert.equal(late.status, 200);
    const donation = await donationFor(order);
    assert.equal(donation.status, 'captured');
    assert.equal(donation.razorpayPaymentId, `pay_${order.id}`);
    assert.deepEqual(await campaignState(campaign), [30, 'active']);
  });

  test('a refunded donation is not counted again', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 30);
    await t.Donation.updateOne(
      { razorpayOrderId: order.id },
      { status: 'refunded' },
    );
    await t.paymentEvent('captured', order);
    await t.verifyPayment(donor, order);
    assert.equal((await donationFor(order)).status, 'refunded');
    assert.deepEqual(await campaignState(campaign), [0, 'active']);
  });

  test('if the total cannot be saved, the donation is not marked as paid', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 30);
    // Every way to change a campaign, whichever one is used
    const { updateOne, findByIdAndUpdate, findOneAndUpdate } = t.Campaign;
    const fail = () => {
      throw new Error('The database went away');
    };
    Object.assign(t.Campaign, {
      updateOne: fail,
      findByIdAndUpdate: fail,
      findOneAndUpdate: fail,
    });
    const logged = console.error;
    console.error = () => {};
    try {
      assert.equal((await t.paymentEvent('captured', order)).status, 500);
    } finally {
      Object.assign(t.Campaign, {
        updateOne,
        findByIdAndUpdate,
        findOneAndUpdate,
      });
      console.error = logged;
    }
    assert.equal((await donationFor(order)).status, 'created');
    // Razorpay sends it again
    assert.equal((await t.paymentEvent('captured', order)).status, 200);
    assert.deepEqual(await campaignState(campaign), [30, 'active']);
  });
});

describe('money already paid is never refused', () => {
  test('two payments that together pass the goal both count, and it closes', async () => {
    const campaign = await t.makeCampaign(creator, { amountNeeded: 100 });
    const [first, second] = [
      await newOrder(campaign, 80),
      await newOrder(campaign, 70),
    ];
    const results = await Promise.all([
      t.verifyPayment(donor, first),
      t.paymentEvent('captured', second),
    ]);
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200],
    );
    assert.deepEqual(await campaignState(campaign), [150, 'closed']);
  });

  test('a campaign above its goal can still be edited', async () => {
    const campaign = await t.makeCampaign(creator, { amountNeeded: 100 });
    await t.Campaign.updateOne({ _id: campaign._id }, { amountRaised: 150 });
    const res = await t.request('PATCH', `/campaign/${campaign.slug}`, {
      as: creator,
      body: { payoutDetails: { method: 'upi', upiId: 'other@testbank' } },
    });
    assert.equal(res.status, 200, res.text);
  });

  for (const [name, change] of [
    ['closed', { status: 'closed' }],
    ['flagged', { status: 'flagged' }],
    ['deleted', { isDeleted: true }],
  ]) {
    test(`it counts when the campaign was ${name} in the meantime`, async () => {
      const campaign = await t.makeCampaign(creator);
      const [first, second] = [
        await newOrder(campaign, 5),
        await newOrder(campaign, 6),
      ];
      await t.Campaign.updateOne({ _id: campaign._id }, change);
      assert.equal((await t.verifyPayment(donor, first)).status, 200);
      assert.equal((await t.paymentEvent('captured', second)).status, 200);
      const saved = await t.Campaign.findById(campaign._id);
      assert.equal(saved.amountRaised, 11);
      assert.equal(saved.status, change.status ?? 'active');
    });
  }

  test('it is recorded even when the campaign no longer exists', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 5);
    await t.Campaign.deleteOne({ _id: campaign._id });
    assert.equal((await t.verifyPayment(donor, order)).status, 200);
    assert.equal((await donationFor(order)).status, 'captured');
  });
});

describe('approving a campaign that already reached its goal', () => {
  for (const [action, status] of [
    ['approve', 'pending'],
    ['reinstate', 'flagged'],
  ]) {
    test(`${action} closes it`, async () => {
      const campaign = await t.makeCampaign(creator, {
        amountNeeded: 100,
        amountRaised: 100,
        status,
      });
      const res = await t.request(
        'PATCH',
        `/admin/campaigns/${campaign._id}/${action}`,
        { as: admin },
      );
      assert.equal(res.status, 200, res.text);
      assert.equal(res.data.campaign.status, 'closed');
      assert.deepEqual(await campaignState(campaign), [100, 'closed']);
    });
  }
});

describe('starting a donation', () => {
  test('the amount must be whole rupees, from 1 up to what is still needed', async () => {
    const campaign = await t.makeCampaign(creator, {
      amountNeeded: 100,
      amountRaised: 60,
    });
    for (const amount of [
      undefined,
      null,
      0,
      -5,
      0.5,
      10.5,
      41,
      1e300,
      '20',
      'abc',
      true,
      [20],
      {},
    ]) {
      const res = await t.createOrder(donor, campaign, amount);
      assert.equal(res.status, 400, `${JSON.stringify(amount)}: ${res.text}`);
    }
    const tooMuch = await t.createOrder(donor, campaign, 41);
    assert.match(tooMuch.json.message, /₹40/);
    assert.equal(await t.Donation.countDocuments({ campaign }), 0);
    await newOrder(campaign, 40);
    await newOrder(campaign, 1);
  });

  test('older goals with a fraction can still be reached', async () => {
    const campaign = await t.makeCampaign(creator, { amountNeeded: 100 });
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $set: { amountNeeded: 100.5, amountRaised: 100 } },
    );
    const order = await newOrder(campaign, 1);
    await t.verifyPayment(donor, order);
    assert.deepEqual(await campaignState(campaign), [101, 'closed']);
  });

  test('only live fundraising campaigns of someone else', async () => {
    const deleted = await t.makeCampaign(creator, { isDeleted: true });
    assert.equal((await t.createOrder(donor, deleted, 5)).status, 404);
    for (const status of ['pending', 'flagged', 'rejected', 'closed']) {
      const campaign = await t.makeCampaign(creator, { status });
      assert.equal((await t.createOrder(donor, campaign, 5)).status, 400);
    }
    const goods = await t.makeCampaign(creator, { type: 'goods-donation' });
    assert.equal((await t.createOrder(donor, goods, 5)).status, 400);
    const own = await t.makeCampaign(creator);
    assert.equal((await t.createOrder(creator, own, 5)).status, 400);
    assert.equal((await t.createOrder(undefined, own, 5)).status, 401);
    assert.equal((await t.createOrder(donor, {}, 5)).status, 404);
    assert.equal((await t.createOrder(donor, { _id: 'x' }, 5)).status, 400);
  });

  test('payments are captured automatically, whatever the Razorpay settings', async () => {
    const order = await newOrder(await t.makeCampaign(creator), 5);
    assert.equal(order.amount, 500);
    assert.equal(order.payment.capture, 'automatic');
  });

  test('a problem at Razorpay is explained and never looks like a logout', async () => {
    const campaign = await t.makeCampaign(creator);
    const { create } = t.razorpay.orders;
    const logged = console.error;
    console.error = () => {};
    try {
      t.razorpay.orders.create = async () => {
        throw {
          statusCode: 401,
          error: { code: 'BAD_REQUEST_ERROR', description: 'Bad key' },
        };
      };
      const res = await t.createOrder(donor, campaign, 5);
      assert.equal(res.status, 502);
      assert.doesNotMatch(res.text, /Bad key/);

      t.razorpay.orders.create = async () => {
        throw {
          statusCode: 400,
          error: { description: 'Amount exceeds maximum amount allowed.' },
        };
      };
      const tooLarge = await t.createOrder(donor, campaign, 5);
      assert.equal(tooLarge.status, 400);
      assert.match(tooLarge.json.message, /smaller amount/);
    } finally {
      t.razorpay.orders.create = create;
      console.error = logged;
    }
  });

  test('donations cannot be written directly', async () => {
    const campaign = await t.makeCampaign(creator);
    const res = await t.request('POST', `/donations/${campaign.slug}`, {
      as: donor,
      body: { amount: 5, razorpayPaymentId: 'pay_forged', paidAt: new Date() },
    });
    assert.equal(res.status, 404);
    assert.equal(await t.Donation.countDocuments({ campaign }), 0);
  });
});

describe('confirming a payment', () => {
  test('a wrong or missing signature is refused, even for a paid donation', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 5);
    const attempt = (fields) =>
      t.request('POST', '/payments/verify-payment', {
        as: creator,
        body: {
          order_id: order.id,
          payment_id: 'pay_1',
          signature: 'a'.repeat(64),
          ...fields,
        },
      });
    const bad = [
      {},
      { signature: undefined },
      { signature: '' },
      { signature: 'ü'.repeat(64) },
      { signature: ['a'.repeat(64)] },
      { payment_id: undefined },
      { order_id: { a: 1 } },
    ];
    for (const fields of bad) {
      const res = await attempt(fields);
      assert.equal(res.status, 400, JSON.stringify(fields) + res.text);
    }
    assert.deepEqual(await campaignState(campaign), [0, 'active']);

    await t.verifyPayment(donor, order);
    const res = await attempt({});
    assert.equal(res.status, 400);
    assert.equal(res.data, undefined);
  });

  test('an unknown order is a 404', async () => {
    const res = await t.verifyPayment(donor, { id: 'order_unknown' });
    assert.equal(res.status, 404);
  });

  test('a request without a body is a 400', async () => {
    const res = await t.request('POST', '/payments/verify-payment', {
      as: donor,
    });
    assert.equal(res.status, 400);
    const order = await t.request('POST', '/payments/create-order', {
      as: donor,
    });
    assert.equal(order.status, 400);
  });
});

describe('webhook', () => {
  test('malformed calls are refused with a 400', async () => {
    const calls = {
      'no body': t.request('POST', '/webhooks/razorpay'),
      'no signature': t.request('POST', '/webhooks/razorpay', { body: {} }),
      'wrong signature': t.sendWebhook('{}', {
        'X-Razorpay-Signature': 'nope',
      }),
      'wrong type': t.sendWebhook('{}', { 'Content-Type': 'text/plain' }),
      'not JSON': t.sendWebhook('{oops'),
      null: t.sendWebhook('null'),
      'no payment': t.sendWebhook('{"event":"payment.captured"}'),
      'no order': t.sendWebhook(
        '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"p"}}}}',
      ),
    };
    for (const [name, call] of Object.entries(calls)) {
      assert.equal((await call).status, 400, name);
    }
  });

  test('events we do not use are accepted, so Razorpay stops resending them', async () => {
    const res = await t.sendWebhook('{"event":"settlement.processed"}');
    assert.equal(res.status, 200);
    const unknown = await t.paymentEvent('captured', { id: 'order_unknown' });
    assert.equal(unknown.status, 200);
  });

  test('a smaller amount or another currency is not counted', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 100);
    const logged = console.error;
    console.error = () => {};
    try {
      for (const fields of [
        { amount: 100 },
        { amount: undefined },
        { currency: 'USD' },
      ]) {
        const res = await t.paymentEvent('captured', order, fields);
        assert.equal(res.status, 200);
      }
    } finally {
      console.error = logged;
    }
    assert.equal((await donationFor(order)).status, 'created');
    assert.deepEqual(await campaignState(campaign), [0, 'active']);
  });

  test('is not limited like normal visitors', async () => {
    const res = await t.sendWebhook('{"event":"settlement.processed"}');
    assert.equal(res.headers.get('ratelimit-limit'), null);
    assert.equal(res.headers.get('x-ratelimit-limit'), null);
    const normal = await t.request('GET', '/campaign');
    assert.ok(normal.headers.get('x-ratelimit-limit'));
  });
});

describe('looking at donations', () => {
  const view = (id, as) => t.request('GET', `/donations/${id}`, { as });

  test('my donations say whether the campaign can still be opened', async () => {
    const person = await t.makeUser();
    const [live, flagged, deleted, erased] = await Promise.all([
      t.makeCampaign(creator, { title: 'A live campaign' }),
      t.makeCampaign(creator, { title: 'A flagged campaign' }),
      t.makeCampaign(creator, { title: 'A deleted campaign' }),
      t.makeCampaign(creator, { title: 'An erased campaign' }),
    ]);
    const orders = [];
    for (const campaign of [live, flagged, deleted, erased]) {
      orders.push(await newOrder(campaign, 5, person));
    }
    await t.Campaign.updateOne({ _id: flagged._id }, { status: 'flagged' });
    await t.Campaign.updateOne({ _id: deleted._id }, { isDeleted: true });
    await t.Campaign.deleteOne({ _id: erased._id });

    const res = await t.request('GET', '/donations/me', { as: person });
    assert.equal(res.status, 200, res.text);
    // Newest first
    assert.deepEqual(
      res.data.donations.map(({ campaign }) => campaign),
      [
        null,
        [deleted, 'A deleted campaign', 'deleted', false],
        [flagged, 'A flagged campaign', 'flagged', false],
        [live, 'A live campaign', 'active', true],
      ].map(
        (row) =>
          row && {
            _id: row[0]._id.toString(),
            title: row[1],
            slug: row[0].slug,
            status: row[2],
            isPublic: row[3],
          },
      ),
    );

    const erasedDonation = await donationFor(orders[3]);
    assert.equal((await view(erasedDonation._id, person)).status, 200);
    assert.equal((await view(erasedDonation._id, admin)).status, 200);
    assert.equal((await view(erasedDonation._id, creator)).status, 403);
  });

  test('only the donor, the creator and admins can open one', async () => {
    const campaign = await t.makeCampaign(creator);
    const { _id } = await donationFor(await newOrder(campaign, 5));
    for (const [as, status] of [
      [undefined, 401],
      [await t.makeUser(), 403],
      [await t.makeUser('moderator'), 403],
      [donor, 200],
      [creator, 200],
      [admin, 200],
    ]) {
      assert.equal((await view(_id, as)).status, status);
    }
  });

  test('the creator sees the newest donations first', async () => {
    const campaign = await t.makeCampaign(creator);
    const ages = [2, 5, 1]; // in days, not in the order they are stored
    for (const days of ages) {
      const order = await newOrder(campaign, days);
      await t.Donation.collection.updateOne(
        { razorpayOrderId: order.id },
        { $set: { createdAt: new Date(Date.now() - days * 864e5) } },
      );
    }
    const path = `/campaign/${campaign.slug}/donations`;
    const { donations } = (await t.request('GET', path, { as: creator })).data;
    assert.deepEqual(
      donations.map(({ amount }) => amount),
      [1, 2, 5],
    );
  });

  test('the creator sees who gave how much, but no email or payment numbers', async () => {
    const campaign = await t.makeCampaign(creator);
    const order = await newOrder(campaign, 5);
    await t.verifyPayment(donor, order);
    const { _id } = await donationFor(order);

    const forCreator = (await view(_id, creator)).data.donation;
    assert.deepEqual(forCreator.donor, { _id: donor.id, name: donor.name });
    assert.equal(forCreator.amount, 5);
    assert.equal(forCreator.status, 'captured');
    assert.ok(forCreator.paidAt);
    const secrets = new RegExp(`${donor.email}|${order.id}`);
    assert.doesNotMatch(JSON.stringify(forCreator), secrets);

    for (const as of [donor, admin]) {
      const { donation } = (await view(_id, as)).data;
      assert.equal(donation.donor.email, donor.email);
      assert.equal(donation.razorpayOrderId, order.id);
    }
  });
});
