/** The acknowledgements and the event pass that somebody can print. */
const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');

const REASON = 'The photos do not match the text';
const NEW_TITLE = { title: 'A completely different title' };
const ADDRESS = '12 Main Road, Nagpur';

let creator, asha, other, moderator, admin;

before(async () => {
  await t.start();
  [creator, asha, other, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Organiser' }),
    t.makeUser('user', { name: 'Asha Rao' }),
    t.makeUser('user', { name: 'Ravi' }),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
after(t.stop);
beforeEach(() => t.Campaign.deleteMany());

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res;
};
const refused = (res, status, message) => {
  assert.equal(res.status, status, res.text);
  assert.match(res.json.message, message);
  assert.equal(res.data, undefined);
};
/** Somebody else may use the same browser later. */
const isNotCached = (res) =>
  assert.equal(res.headers.get('cache-control'), 'no-store');

const UNKNOWN_IDS = ['65f000000000000000000000', 'abc', '123456789012', '%20'];

/** Nobody but `asha` finds it, whoever they are. */
const isOnlyForAsha = async (path) => {
  ok(await t.request('GET', path, { as: asha }));
  for (const as of [other, creator, moderator, admin]) {
    refused(await t.request('GET', path, { as }), 404, /not found\.$/);
  }
  refused(await t.request('GET', path), 401, /./);
};

describe('the acknowledgement for a donation', () => {
  const open = (id, as = asha) =>
    t.request('GET', `/donations/${id}/receipt`, { as });
  const change = ({ _id }, fields) => t.Donation.updateOne({ _id }, fields);

  /** `asha` donates ₹250. Returns the campaign and the donation. */
  const donate = async () => {
    const campaign = await t.makeCampaign(creator);
    const { order } = ok(await t.createOrder(asha, campaign, 250), 201).data;
    ok(await t.verifyPayment(asha, order, `pay_${order.id}`));
    const donation = await t.Donation.findOne({ razorpayOrderId: order.id });
    return { campaign, donation, order };
  };

  test('has what is printed, and nothing else', async () => {
    const { campaign, donation, order } = await donate();
    const res = ok(await open(donation.id));
    assert.deepEqual(res.data, {
      receipt: {
        donor: 'Asha Rao',
        campaign: campaign.title,
        amount: 250,
        paidAt: donation.paidAt.toISOString(),
        razorpayPaymentId: `pay_${order.id}`,
        isTest: true,
      },
    });
    isNotCached(res);
  });

  test('is only for the donor', async () => {
    const { donation } = await donate();
    await isOnlyForAsha(`/donations/${donation.id}/receipt`);
  });

  test('is not found with an unknown or malformed ID', async () => {
    for (const id of UNKNOWN_IDS) {
      refused(await open(id), 404, /^Donation not found\.$/);
    }
  });

  test('is only there for a confirmed payment', async () => {
    const { donation } = await donate();
    for (const status of ['created', 'failed']) {
      await change(donation, { status });
      refused(await open(donation.id), 409, /^This payment is not confirmed/);
    }
    await change(donation, { status: 'refunded' });
    refused(await open(donation.id), 409, /^This donation was refunded/);
    // The reason is only for the donor too
    refused(await open(donation.id, other), 404, /not found/);
  });

  test('is still there when the campaign is hidden, deleted or erased', async () => {
    const { campaign, donation } = await donate();
    const titleNow = async () =>
      ok(await open(donation.id)).data.receipt.campaign;
    for (const fields of [
      { status: 'flagged' },
      { status: 'closed' },
      { isDeleted: true },
    ]) {
      await t.Campaign.updateOne({ _id: campaign._id }, fields);
      assert.equal(await titleNow(), campaign.title);
    }
    await t.Campaign.deleteOne({ _id: campaign._id });
    assert.equal(await titleNow(), null);
  });

  test('leaves out what an older donation does not have', async () => {
    const { donation } = await donate();
    await change(donation, { $unset: { paidAt: 1, razorpayPaymentId: 1 } });
    const { receipt } = ok(await open(donation.id)).data;
    assert.ok(!('paidAt' in receipt));
    assert.ok(!('razorpayPaymentId' in receipt));
  });

  describe('says whether it was a test', () => {
    const isTest = async ({ donation }) =>
      ok(await open(donation.id)).data.receipt.isTest;
    /** Run this with another Razorpay key. */
    const withKey = async (key, run) => {
      const before = process.env.RAZORPAY_KEY_ID;
      process.env.RAZORPAY_KEY_ID = key;
      try {
        return await run();
      } finally {
        process.env.RAZORPAY_KEY_ID = before;
      }
    };

    test('by the key it was paid with, also after the key has changed', async () => {
      const inTest = await withKey('rzp_test_abc', donate);
      const inReal = await withKey('rzp_live_abc', donate);
      assert.equal(inTest.donation.isTest, true);
      assert.equal(inReal.donation.isTest, false);

      for (const key of ['rzp_test_abc', 'rzp_live_abc']) {
        await withKey(key, async () => {
          assert.equal(await isTest(inTest), true);
          assert.equal(await isTest(inReal), false);
        });
      }
    });

    test('an older donation, which does not say it, was one', async () => {
      const made = await donate();
      await change(made.donation, { $unset: { isTest: 1 } });
      assert.equal(await withKey('rzp_live_abc', () => isTest(made)), true);
    });
  });
});

describe('the acknowledgement for goods', () => {
  const open = (id, as = asha) =>
    t.request('GET', `/goods-donations/${id}/receipt`, { as });
  const patch = (id, action, as) =>
    t.request('PATCH', `/goods-donations/${id}/${action}`, { as });

  const pledge = async () => {
    const campaign = await t.makeCampaign(creator, {
      type: 'goods-donation',
      items: [
        { name: 'Rice', needed: 10, unit: 'kg' },
        { name: 'Blankets', needed: 5, unit: 'pieces' },
      ],
    });
    const res = await t.request(
      'POST',
      `/goods-donations/campaigns/${campaign.slug}`,
      {
        as: asha,
        body: {
          address: ADDRESS,
          items: [
            { item: 'Rice', quantity: 4 },
            { item: 'Blankets', quantity: 1 },
          ],
          preferredCollectionDate: new Date(Date.now() + 7 * 864e5),
        },
      },
    );
    return { campaign, made: ok(res, 201).data.donation };
  };
  const collected = async () => {
    const result = await pledge();
    ok(await patch(result.made._id, 'collect', creator));
    return result;
  };

  test('has what is printed with both days, but no address', async () => {
    const { campaign, made } = await collected();
    const { collectedAt } = await GoodsDonation.findById(made._id);
    const res = ok(await open(made._id));
    assert.deepEqual(res.data, {
      receipt: {
        donor: 'Asha Rao',
        campaign: campaign.title,
        items: [
          { item: 'Rice', quantity: 4, unit: 'kg' },
          { item: 'Blankets', quantity: 1, unit: 'pieces' },
        ],
        pledgedAt: made.createdAt,
        collectedAt: collectedAt.toISOString(),
      },
    });
    assert.doesNotMatch(res.text, /Main Road|address|preferred/);
    isNotCached(res);
  });

  test('is also there for an older pledge without a day of collection', async () => {
    const { made } = await collected();
    await GoodsDonation.updateOne(
      { _id: made._id },
      { $unset: { collectedAt: 1 } },
    );
    const { receipt } = ok(await open(made._id)).data;
    assert.equal(receipt.pledgedAt, made.createdAt);
    assert.ok(!('collectedAt' in receipt));
  });

  test('is only for the donor', async () => {
    const { made } = await collected();
    await isOnlyForAsha(`/goods-donations/${made._id}/receipt`);
  });

  test('is not found with an unknown or malformed ID', async () => {
    for (const id of UNKNOWN_IDS) {
      refused(await open(id), 404, /^Donation not found\.$/);
    }
  });

  test('is only there when they were collected', async () => {
    const waiting = await pledge();
    refused(await open(waiting.made._id), 409, /not collected yet/);

    const released = await pledge();
    ok(await patch(released.made._id, 'release', creator));
    refused(await open(released.made._id), 409, /^This pledge was released/);

    const cancelled = await pledge();
    ok(await patch(cancelled.made._id, 'cancel', asha));
    refused(await open(cancelled.made._id), 409, /^This pledge was cancelled/);
  });

  test('leaves out what an older pledge or an erased campaign does not have', async () => {
    const { campaign, made } = await collected();
    await GoodsDonation.updateOne(
      { _id: made._id },
      { $unset: { 'items.$[].unit': 1 } },
    );
    await t.Campaign.deleteOne({ _id: campaign._id });
    const { receipt } = ok(await open(made._id)).data;
    assert.equal(receipt.campaign, null);
    assert.deepEqual(receipt.items, [
      { item: 'Rice', quantity: 4 },
      { item: 'Blankets', quantity: 1 },
    ]);
  });
});

describe('the event pass', () => {
  const open = (campaign, as = asha) =>
    t.request('GET', `/campaign/${campaign.slug}/pass`, { as });
  const join = async (campaign, as = asha) =>
    ok(await t.request('POST', `/campaign/${campaign.slug}/join`, { as }), 201)
      .data.participant._id;
  const leave = async (campaign, as = asha) =>
    ok(await t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as }));
  /** The IDs in the organiser's list. */
  const list = async (campaign) =>
    ok(
      await t.request('GET', `/campaign/${campaign.slug}/participants`, {
        as: creator,
      }),
    ).data.participants.map(({ _id }) => _id);

  const edit = (campaign, body, as = creator) =>
    t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });
  const remove = (campaign) =>
    t.request('DELETE', `/campaign/${campaign.slug}`, { as: creator });
  const moderate = (action, campaign, as = moderator) =>
    t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
      as,
      body: { reason: REASON },
    });

  const make = (fields) =>
    t.makeCampaign(creator, { type: 'participation', ...fields });
  const makeJoined = async (fields) => {
    const campaign = await make(fields);
    return { campaign, participation: await join(campaign) };
  };

  test('has what is printed, and when it was created by the clock of the server', async () => {
    const { campaign, participation } = await makeJoined();
    const from = Date.now();
    const res = ok(await open(campaign));
    const { createdAt, ...pass } = res.data.pass;
    assert.deepEqual(Object.keys(res.data), ['pass']);
    assert.deepEqual(pass, {
      participation,
      name: 'Asha Rao',
      campaign: campaign.title,
      eventStart: campaign.eventStart.toISOString(),
      eventEnd: campaign.eventEnd.toISOString(),
      address: 'Nagpur, Maharashtra',
    });
    const created = new Date(createdAt).getTime();
    assert.ok(created >= from && created <= Date.now(), createdAt);
    isNotCached(res);
  });

  test('is also there for a community drive', async () => {
    const { campaign } = await makeJoined({ type: 'community-drive' });
    ok(await open(campaign));
  });

  test('is only for somebody who has joined', async () => {
    const { campaign } = await makeJoined();
    await isOnlyForAsha(`/campaign/${campaign.slug}/pass`);
    // Somebody else who has joined gets their own
    const theirs = await join(campaign, other);
    const { pass } = ok(await open(campaign, other)).data;
    assert.deepEqual([pass.name, pass.participation], ['Ravi', theirs]);
  });

  test('is not found for a campaign that does not exist', async () => {
    for (const slug of ['no-such-campaign', ...UNKNOWN_IDS]) {
      refused(await open({ slug }), 404, /^Event pass not found\.$/);
    }
  });

  test("goes with leaving, together with the place in the organiser's list", async () => {
    const { campaign, participation: first } = await makeJoined();
    assert.deepEqual(await list(campaign), [first]);

    await leave(campaign);
    refused(await open(campaign), 404, /^Event pass not found\.$/);
    assert.deepEqual(await list(campaign), []);

    // Joining again gives a new one, with another reference
    const second = await join(campaign);
    assert.notEqual(second.slice(-6), first.slice(-6));
    assert.equal(ok(await open(campaign)).data.pass.participation, second);
    assert.deepEqual(await list(campaign), [second]);
  });

  test('always has the date and place of now', async () => {
    const { campaign } = await makeJoined();
    const later = t.makeEvent({ inDays: 30, days: 3 });
    const location = {
      type: 'Point',
      coordinates: [79.07, 21.09],
      address: 'Wardha',
    };
    ok(await edit(campaign, { ...later, location }));
    const { pass } = ok(await open(campaign)).data;
    assert.deepEqual(
      [pass.eventStart, pass.eventEnd, pass.address],
      [later.eventStart, later.eventEnd, 'Wardha'],
    );
  });

  test('is also there while the event is running, and after it', async () => {
    const { campaign } = await makeJoined();
    for (const event of [{ inDays: -2, days: 5 }, { inDays: -3 }]) {
      await t.setEvent(campaign, t.makeEvent(event));
      ok(await open(campaign));
    }
  });

  test('needs a date', async () => {
    const { campaign } = await makeJoined();
    await t.setEvent(campaign, {});
    refused(await open(campaign), 409, /^The organiser has not added a date/);
  });

  const HIDDEN = /^This campaign is hidden at the moment/;
  /** What happened to the campaign, and why it has no pass then. */
  const CASES = {
    'ended by its creator': [
      (one) => t.request('PATCH', `/campaign/${one.slug}/end`, { as: creator }),
      'closed',
      /^This campaign is closed/,
    ],
    'edited while it was live': [(one) => edit(one, NEW_TITLE), 'pending'],
    'edited while it was live, then by an admin': [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        return edit(one, { category: 'medical' }, admin);
      },
      'pending',
    ],
    flagged: [(one) => moderate('flag', one), 'flagged', HIDDEN],
    'flagged, then reinstated': [
      async (one) => {
        ok(await moderate('flag', one));
        return moderate('reinstate', one);
      },
      'active',
    ],
    rejected: [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        return moderate('reject', one);
      },
      'rejected',
      HIDDEN,
    ],
    'rejected, then sent again': [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        ok(await moderate('reject', one));
        return edit(one, { category: 'medical' });
      },
      'pending',
      HIDDEN,
    ],
    deleted: [remove, 'active', /^This campaign was removed/],
    'deleted, then restored': [
      async (one) => {
        ok(await remove(one), 204);
        return moderate('restore', one, admin);
      },
      'pending',
      HIDDEN,
    ],
  };

  for (const [name, [change, status, reason]] of Object.entries(CASES)) {
    test(`${name}: there is ${reason ? 'none' : 'one'}`, async () => {
      const { campaign } = await makeJoined();
      const res = await change(campaign);
      assert.ok(res.status < 300, res.text);
      const { status: now } = await t.Campaign.findById(campaign._id);
      assert.equal(now, status);

      const answer = await open(campaign);
      if (!reason) ok(answer);
      else {
        refused(answer, 409, reason);
        assert.doesNotMatch(answer.text, /Nagpur|eventStart/);
      }
      assert.ok(!answer.text.includes('moderationHistory'), answer.text);
      // Others don't even learn that it exists
      refused(await open(campaign, other), 404, /not found/);
    });
  }

  test('is not found when the campaign was erased', async () => {
    const { campaign } = await makeJoined();
    ok(await remove(campaign), 204);
    ok(
      await t.request('DELETE', `/admin/campaigns/${campaign._id}`, {
        as: admin,
      }),
      204,
    );
    assert.equal(await Participation.exists({ campaign: campaign._id }), null);
    refused(await open(campaign), 404, /^Event pass not found\.$/);
  });
});
