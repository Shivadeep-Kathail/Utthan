const {
  test,
  before,
  beforeEach,
  after,
  describe,
  mock,
} = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const stats = require('../services/stats');
const { startOfWeek, startOfMonth } = require('../utils/indiaTime');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
let creator, donor, friend, moderator, admin;

before(async () => {
  await t.start();
  [creator, donor, friend, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Creator' }),
    t.makeUser('user', { name: 'Donor' }),
    t.makeUser('user', { name: 'Friend' }),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
beforeEach(() =>
  Promise.all(
    [t.Campaign, t.Donation, GoodsDonation, Participation].map((Model) =>
      Model.deleteMany(),
    ),
  ),
);
after(t.stop);

const ok = (res) => {
  assert.ok(res.status < 300, res.text);
  return res.data;
};
const join = (campaign, as) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as }).then(ok);
const leave = (campaign, as) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as }).then(ok);
const pledge = async (campaign, items) => {
  const body = {
    address: '12 Main Road, Nagpur',
    items: Object.entries(items).map(([item, quantity]) => ({
      item,
      quantity,
    })),
    preferredCollectionDate: new Date(Date.now() + 7 * DAY),
  };
  const path = `/goods-donations/campaigns/${campaign.slug}`;
  return ok(await t.request('POST', path, { as: donor, body })).donation;
};
const collect = ({ _id }) =>
  t
    .request('PATCH', `/goods-donations/${_id}/collect`, { as: creator })
    .then(ok);
const order = async (campaign, amount) =>
  ok(await t.createOrder(donor, campaign, amount)).order;

/** Save a donation directly, in any state. */
const makeDonation = (campaign, fields) =>
  t.Donation.create({ donor: donor.id, campaign: campaign._id, ...fields });

/** Count again by reading every record, without the database's help. */
const countByHand = async () => {
  const [campaigns, donations, pledges, participations] = await Promise.all([
    t.Campaign.find(),
    t.Donation.find(),
    GoodsDonation.find(),
    Participation.find(),
  ]);
  const isPublic = (id) =>
    campaigns.some(
      (c) =>
        c._id.equals(id) &&
        !c.isDeleted &&
        ['active', 'closed'].includes(c.status),
    );
  const add = (numbers) => numbers.reduce((total, n) => total + n, 0);
  return {
    amountRaised: add(
      donations.filter((d) => d.status === 'captured').map((d) => d.amount),
    ),
    activeCampaigns: campaigns.filter(
      (c) => c.status === 'active' && !c.isDeleted,
    ).length,
    participants: new Set(
      participations
        .filter((p) => isPublic(p.campaign))
        .map((p) => String(p.participant)),
    ).size,
    itemsCollected: add(
      pledges
        .filter((p) => p.status === 'collected')
        .flatMap((p) => p.items.map((i) => i.quantity)),
    ),
  };
};

/** The statistics must be these numbers, and agree with countByHand. */
const expectStats = async (expected) => {
  const counted = await stats.countPublicStats();
  assert.deepEqual(counted, {
    amountRaised: 0,
    activeCampaigns: 0,
    participants: 0,
    itemsCollected: 0,
    ...expected,
  });
  assert.deepEqual(counted, await countByHand());
};

describe('public numbers', () => {
  test('are all zero on a new site', () => expectStats({}));

  test('follow donations, but only the ones that were paid', async () => {
    const campaign = await t.makeCampaign(creator);
    const paid = await order(campaign, 300);
    const declined = await order(campaign, 200);
    await expectStats({ activeCampaigns: 1 });

    ok(await t.verifyPayment(donor, paid));
    ok(await t.paymentEvent('captured', paid));
    ok(await t.paymentEvent('failed', declined));
    await expectStats({ activeCampaigns: 1, amountRaised: 300 });

    // The donor tries the declined one again, and this time it is paid
    ok(await t.paymentEvent('captured', declined));
    await expectStats({ activeCampaigns: 1, amountRaised: 500 });

    // The goal of 1000 is reached, so the campaign closes
    ok(await t.verifyPayment(donor, await order(campaign, 500)));
    await expectStats({ amountRaised: 1000 });
  });

  test('never include failed, unfinished or refunded donations', async () => {
    const campaign = await t.makeCampaign(creator);
    for (const status of ['created', 'failed', 'refunded']) {
      await makeDonation(campaign, { status, amount: 700 });
    }
    await expectStats({ activeCampaigns: 1 });
  });

  test('keep money and items of campaigns that were removed', async () => {
    const hidden = { isDeleted: true };
    const funds = await t.makeCampaign(creator, hidden);
    const goods = await t.makeCampaign(creator, {
      type: 'goods-donation',
      ...hidden,
    });
    await makeDonation(funds, { status: 'captured', amount: 250 });
    await GoodsDonation.create({
      donor: donor.id,
      campaign: goods._id,
      address: 'Nagpur',
      items: [{ item: 'Rice', quantity: 3 }],
      status: 'collected',
      preferredCollectionDate: new Date(),
    });
    await expectStats({ amountRaised: 250, itemsCollected: 3 });
  });

  test('count active campaigns only', async () => {
    for (const status of [
      'pending',
      'active',
      'flagged',
      'rejected',
      'closed',
    ]) {
      await t.makeCampaign(creator, { status });
    }
    await t.makeCampaign(creator, { isDeleted: true });
    await expectStats({ activeCampaigns: 1 });
  });

  test('follow joining and leaving, and count each person once', async () => {
    const [run, cleanUp] = await Promise.all([
      t.makeCampaign(creator, { type: 'participation', title: 'A long run' }),
      t.makeCampaign(creator, { type: 'participation', title: 'A clean up' }),
    ]);
    await join(run, donor);
    await join(cleanUp, donor);
    await expectStats({ activeCampaigns: 2, participants: 1 });
    await join(run, friend);
    await expectStats({ activeCampaigns: 2, participants: 2 });

    await leave(run, donor);
    await expectStats({ activeCampaigns: 2, participants: 2 });
    await leave(cleanUp, donor);
    await expectStats({ activeCampaigns: 2, participants: 1 });
  });

  test('count people only in campaigns the public can see', async () => {
    const states = [
      { status: 'closed' },
      { status: 'pending' },
      { status: 'flagged' },
      { status: 'rejected' },
      { isDeleted: true },
    ];
    for (const state of states) {
      const campaign = await t.makeCampaign(creator, {
        type: 'participation',
        ...state,
      });
      await Participation.create({
        campaign: campaign._id,
        participant: new t.mongoose.Types.ObjectId(),
      });
    }
    // This campaign was erased from the database
    await Participation.create({
      campaign: new t.mongoose.Types.ObjectId(),
      participant: donor.id,
    });
    await expectStats({ participants: 1 });
  });

  test('count items when they are collected, not when pledged', async () => {
    const campaign = await t.makeCampaign(creator, {
      type: 'goods-donation',
      items: [
        { name: 'Rice', needed: 10 },
        { name: 'Blankets', needed: 5 },
      ],
    });
    const first = await pledge(campaign, { Rice: 4, Blankets: 2 });
    const second = await pledge(campaign, { Rice: 1 });
    ok(
      await t.request('PATCH', `/goods-donations/${second._id}/cancel`, {
        as: donor,
      }),
    );
    await expectStats({ activeCampaigns: 1 });

    await collect(first);
    await expectStats({ activeCampaigns: 1, itemsCollected: 6 });
  });
});

describe('GET /stats', () => {
  const get = async (options) => ok(await t.request('GET', '/stats', options));

  // The time only moves when a test says so. It never goes back, because the
  // numbers are kept until a certain time.
  before(() => mock.timers.enable({ apis: ['Date'], now: Date.now() }));
  beforeEach(() => mock.timers.tick(5 * MINUTE));
  after(() => mock.timers.reset());

  test('is public and returns the same numbers to everyone', async () => {
    await makeDonation(await t.makeCampaign(creator), {
      status: 'captured',
      amount: 40,
    });
    const expected = {
      stats: {
        amountRaised: 40,
        activeCampaigns: 1,
        participants: 0,
        itemsCollected: 0,
      },
    };
    for (const as of [undefined, donor, creator, moderator, admin]) {
      assert.deepEqual(await get({ as }), expected);
    }
  });

  test('counts again after five minutes, not before', async () => {
    const active = async () => (await get()).stats.activeCampaigns;
    assert.equal(await active(), 0);
    await t.makeCampaign(creator);
    mock.timers.tick(5 * MINUTE - 1);
    assert.equal(await active(), 0);
    mock.timers.tick(1);
    assert.equal(await active(), 1);
  });

  test('visitors at the same moment share one count', async (context) => {
    const count = context.mock.method(t.Donation, 'aggregate');
    await Promise.all(Array.from({ length: 20 }, () => get()));
    assert.equal(count.mock.callCount(), 1);
  });

  test('a failure is not remembered', async (context) => {
    context.mock.method(console, 'error', () => {});
    context.mock.method(
      t.Donation,
      'aggregate',
      () => Promise.reject(new Error('The database is away')),
      { times: 1 },
    );
    const failed = await t.request('GET', '/stats');
    assert.equal(failed.status, 500);
    assert.doesNotMatch(failed.text, /database is away/);
    assert.equal((await get()).stats.amountRaised, 0);
  });
});

describe('GET /admin/stats', () => {
  const get = (as) => t.request('GET', '/admin/stats', { as });
  const read = async () => ok(await get(moderator)).stats;

  test('is for moderators and admins only', async () => {
    const statuses = {};
    for (const [name, as] of Object.entries({
      visitor: undefined,
      user: donor,
      owner: creator,
      moderator,
      admin,
    })) {
      statuses[name] = (await get(as)).status;
    }
    assert.deepEqual(statuses, {
      visitor: 401,
      user: 403,
      owner: 403,
      moderator: 200,
      admin: 200,
    });
  });

  test('is all zero on a new site', async () => {
    assert.deepEqual(await read(), {
      awaitingReview: 0,
      flagged: 0,
      newThisWeek: 0,
      raisedThisMonth: 0,
    });
  });

  test('changes at once when a campaign is reviewed', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await t.makeCampaign(creator, { status: 'pending', isDeleted: true });
    await t.makeCampaign(creator, { status: 'flagged', isDeleted: true });
    const numbers = async () => {
      const { awaitingReview, flagged, newThisWeek } = await read();
      return [awaitingReview, flagged, newThisWeek];
    };
    const moderate = async (action, body = {}) =>
      ok(
        await t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
          as: moderator,
          body,
        }),
      );

    assert.deepEqual(await numbers(), [1, 0, 1]);
    await moderate('approve');
    assert.deepEqual(await numbers(), [0, 0, 1]);
    await moderate('flag', { reason: 'Reported by several people' });
    assert.deepEqual(await numbers(), [0, 1, 1]);
  });

  test('new this week starts on Monday, in Indian time', async () => {
    const monday = startOfWeek(new Date()).getTime();
    for (const createdAt of [monday - 1, monday]) {
      const { _id } = await t.makeCampaign(creator);
      // Mongoose never changes createdAt, so ask the database directly
      await t.Campaign.collection.updateOne(
        { _id },
        { $set: { createdAt: new Date(createdAt) } },
      );
    }
    assert.equal((await read()).newThisWeek, 1);
  });

  test('raised this month goes by the day of payment', async () => {
    const campaign = await t.makeCampaign(creator);
    const first = startOfMonth(new Date()).getTime();
    const paid = (paidAt, amount) =>
      makeDonation(campaign, { status: 'captured', amount, paidAt });
    await paid(new Date(first - 1), 1000);
    await paid(new Date(first), 200);
    await paid(new Date(), 30);
    for (const status of ['created', 'failed', 'refunded']) {
      await makeDonation(campaign, { status, amount: 5, paidAt: new Date() });
    }
    assert.equal((await read()).raisedThisMonth, 230);

    ok(await t.verifyPayment(donor, await order(campaign, 4)));
    assert.equal((await read()).raisedThisMonth, 234);
  });
});

describe('weeks and months in India', () => {
  const cases = [
    // [moment, start of its week, start of its month], all in UTC.
    // Midnight in India is 18:30 of the day before
    ['2026-12-23T12:00:00Z', '2026-12-20T18:30:00Z', '2026-11-30T18:30:00Z'],
    // The last moment of Sunday, and the first of Monday
    [
      '2026-12-20T18:29:59.999Z',
      '2026-12-13T18:30:00Z',
      '2026-11-30T18:30:00Z',
    ],
    ['2026-12-20T18:30:00Z', '2026-12-20T18:30:00Z', '2026-11-30T18:30:00Z'],
    // Already 2027 in India, but not yet in UTC. The week began in 2026
    [
      '2026-12-31T18:29:59.999Z',
      '2026-12-27T18:30:00Z',
      '2026-11-30T18:30:00Z',
    ],
    ['2026-12-31T18:30:00Z', '2026-12-27T18:30:00Z', '2026-12-31T18:30:00Z'],
    // 1 March after a leap day, a Wednesday
    ['2028-02-29T18:30:00Z', '2028-02-27T18:30:00Z', '2028-02-29T18:30:00Z'],
  ];
  for (const [moment, week, month] of cases) {
    test(moment, () => {
      assert.deepEqual(startOfWeek(new Date(moment)), new Date(week));
      assert.deepEqual(startOfMonth(new Date(moment)), new Date(month));
    });
  }
});
