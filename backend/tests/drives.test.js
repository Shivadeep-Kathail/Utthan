/** Community drives: one campaign that asks for money, goods and people. */
const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const reconcile = require('../scripts/reconcile');
const progress = require('../services/campaignProgress');

const DRIVE = 'community-drive';
const MONEY = { amountNeeded: 1000, payoutDetails: t.UPI };
const GOODS = { items: [{ name: 'Rice', needed: 10, unit: 'kg' }] };
const PEOPLE = { participantGoal: 2 };

let creator, donor, helper, moderator;

before(() => t.start());
after(t.stop);
beforeEach(async () => {
  await Promise.all([t.Campaign.deleteMany(), Notification.deleteMany()]);
  [creator, donor, helper, moderator] = [
    await t.makeUser('user', { name: 'Creator' }),
    await t.makeUser('user', { name: 'Donor' }),
    await t.makeUser('user', { name: 'Helper' }),
    await t.makeUser('moderator'),
  ];
});

/** A body without the goals that campaignBody adds to every drive. */
const body = (fields) => {
  const rest = t.campaignBody({ type: DRIVE });
  for (const key of [
    'amountNeeded',
    'payoutDetails',
    'participantGoal',
    'items',
  ])
    delete rest[key];
  return { ...rest, ...fields };
};
const create = (fields) =>
  t.request('POST', '/campaign', { as: creator, body: body(fields) });
const makeDrive = (...parts) =>
  t.Campaign.create({
    ...body(Object.assign({}, ...parts)),
    creator: creator.id,
    status: 'active',
  });

const order = (campaign, amount, as = donor) =>
  t.request('POST', '/payments/create-order', {
    as,
    body: { campaign: campaign._id, amount },
  });
const startPaying = async (campaign, amount) => {
  const res = await order(campaign, amount);
  assert.equal(res.status, 201, res.text);
  return res.data.order;
};
const donate = async (campaign, amount) =>
  t.paymentEvent('captured', await startPaying(campaign, amount));
const pledge = (campaign, quantity, as = donor) =>
  t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
    as,
    body: {
      items: [{ item: 'Rice', quantity }],
      address: 'Nagpur',
      preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
    },
  });
const collect = ({ data }) =>
  t.request('PATCH', `/goods-donations/${data.donation._id}/collect`, {
    as: creator,
  });
const give = async (campaign, quantity) =>
  collect(await pledge(campaign, quantity));
const join = (campaign, as = helper) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as });
const leave = (campaign, as = helper) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as });
const end = (campaign, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}/end`, { as });

const reload = ({ _id }) =>
  t.Campaign.findById(_id).select('+moderationHistory +payoutDetails');
const statusOf = async (campaign) => (await reload(campaign)).status;
/** The texts of these notifications to one person, the oldest first. */
const told = async (user, type) =>
  (await Notification.find({ recipient: user.id, type }).sort('_id')).map(
    (n) => n.text,
  );
const ok = (res, status = 200) => assert.equal(res.status, status, res.text);

describe('creating a drive', () => {
  test('with any two needs, or all three', async () => {
    for (const parts of [
      [MONEY, GOODS],
      [MONEY, PEOPLE],
      [GOODS, PEOPLE],
      [MONEY, GOODS, PEOPLE],
    ]) {
      const fields = Object.assign({}, ...parts);
      const res = await create(fields);
      ok(res, 201);
      const { campaign } = res.data;
      assert.equal(campaign.type, DRIVE);
      assert.equal(campaign.status, 'pending');
      assert.equal(campaign.amountNeeded, fields.amountNeeded);
      assert.equal(campaign.participantGoal, fields.participantGoal);
      assert.equal(campaign.items.length, fields.items?.length ?? 0);
      assert.equal(campaign.payoutDetails, undefined);
    }
  });

  test('fewer than two are refused', async () => {
    const empty = { amountNeeded: null, participantGoal: null, items: [] };
    for (const fields of [
      {},
      MONEY,
      GOODS,
      PEOPLE,
      empty,
      { ...empty, ...MONEY },
      { ...PEOPLE, items: null },
      { ...GOODS, amountNeeded: '', participantGoal: '' },
    ]) {
      const res = await create(fields);
      ok(res, 400);
      assert.match(res.json.message, /at least two of these: money, goods/);
    }
  });

  test('every goal follows the rules of its own type', async () => {
    for (const [fields, message] of [
      [{ ...MONEY, ...GOODS, payoutDetails: undefined }, /Payout details/],
      [{ ...MONEY, ...GOODS, amountNeeded: 0 }, /amountNeeded|minimum/i],
      [{ ...MONEY, ...GOODS, amountNeeded: 2.5 }, /whole number/],
      [{ ...GOODS, participantGoal: -1 }, /participantGoal|minimum/i],
      [{ ...MONEY, items: 'Rice' }, /at least one item/],
      [{ ...MONEY, items: [{ name: 'Rice' }] }, /needed/],
      [{ ...MONEY, items: [{ ...GOODS.items[0], unit: 'tons' }] }, /unit/],
    ]) {
      const res = await create(fields);
      ok(res, 400);
      assert.match(res.json.message, message);
    }
  });

  test('bank details are not kept when no money is raised', async () => {
    for (const amountNeeded of [undefined, null, '']) {
      const { data } = await create({
        ...GOODS,
        ...PEOPLE,
        amountNeeded,
        payoutDetails: t.UPI,
      });
      const saved = await reload(data.campaign);
      assert.equal(saved.payoutDetails, undefined);
    }
  });

  test('totals cannot be sent along', async () => {
    const { data } = await create({
      ...MONEY,
      ...PEOPLE,
      items: [{ ...GOODS.items[0], received: 9 }],
      amountRaised: 999,
      participantCount: 9,
    });
    const { amountRaised, participantCount, items } = await reload(
      data.campaign,
    );
    assert.deepEqual([amountRaised, participantCount], [0, 0]);
    assert.equal(items[0].received, 0);
  });
});

describe('what a drive takes', () => {
  test('everything it asks for', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await donate(drive, 300));
    ok(await give(drive, 4));
    ok(await pledge(drive, 2), 201);
    ok(await join(drive), 201);

    const { data } = await t.request('GET', `/campaign/${drive.slug}`);
    const { campaign } = data;
    assert.equal(campaign.amountRaised, 300);
    assert.equal(campaign.participantCount, 1);
    assert.deepEqual(campaign.items, [
      { name: 'Rice', needed: 10, received: 4, unit: 'kg', pledged: 2 },
    ]);
    assert.deepEqual(
      [
        campaign.fundingProgress,
        campaign.participationProgress,
        campaign.goodsProgress,
      ],
      [30, 50, 40],
    );
    // The live connection sends the same totals
    const { slug, status, ...totals } = await progress.read(drive._id);
    assert.deepEqual([slug, status], [drive.slug, 'active']);
    assert.deepEqual(totals, {
      amountRaised: 300,
      participantCount: 1,
      items: campaign.items,
    });
  });

  test('nothing it does not ask for', async () => {
    const [noMoney, noGoods, noPeople] = [
      await makeDrive(GOODS, PEOPLE),
      await makeDrive(MONEY, PEOPLE),
      await makeDrive(MONEY, GOODS),
    ];
    ok(await order(noMoney, 100), 400);
    ok(await pledge(noGoods, 1), 400);
    ok(await join(noPeople), 400);
    ok(await leave(noPeople), 400);

    assert.equal('amountRaised' in (await progress.read(noMoney._id)), false);
    assert.equal('items' in (await progress.read(noGoods._id)), false);
    assert.equal(
      'participantCount' in (await progress.read(noPeople._id)),
      false,
    );
    const { fundingProgress, goodsProgress } = noMoney.toObject();
    assert.deepEqual([fundingProgress, goodsProgress], [null, 0]);
  });

  test('nothing from its creator', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await order(drive, 100, creator), 400);
    ok(await pledge(drive, 1, creator), 400);
    ok(await join(drive, creator), 400);
  });
});

describe('each part stops by itself', () => {
  test('money: no more donations, but goods and people go on', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await donate(drive, 600));
    assert.deepEqual(await told(creator, 'goal-reached'), []);
    ok(await donate(drive, 400));
    const refused = await order(drive, 1);
    ok(refused, 400);
    assert.match(refused.json.message, /already reached its goal/);

    assert.equal(await statusOf(drive), 'active');
    ok(await pledge(drive, 1), 201);
    ok(await join(drive), 201);
    const texts = await told(creator, 'goal-reached');
    assert.equal(texts.length, 1);
    assert.match(texts[0], /raised its goal of ₹1,000\. It stays open for/);
  });

  test('goods: no more pledges, but money and people go on', async () => {
    const drive = await makeDrive(MONEY, PEOPLE, {
      items: [...GOODS.items, { name: 'Dal', needed: 1 }],
    });
    ok(await give(drive, 10));
    assert.deepEqual(await told(creator, 'goal-reached'), []);
    const dal = await t.request(
      'POST',
      `/goods-donations/campaigns/${drive.slug}`,
      {
        as: donor,
        body: {
          items: [{ item: 'Dal', quantity: 1 }],
          address: 'Nagpur',
          preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
        },
      },
    );
    ok(await collect(dal));

    ok(await pledge(drive, 1), 400);
    assert.equal(await statusOf(drive), 'active');
    ok(await donate(drive, 10));
    ok(await join(drive), 201);
    const texts = await told(creator, 'goal-reached');
    assert.equal(texts.length, 1);
    assert.match(texts[0], /received all the goods it needed\. It stays open/);
  });

  test('people: when it is full, the rest goes on, and a place can be free again', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await join(drive, helper), 201);
    ok(await join(drive, donor), 201);
    ok(await join(drive, moderator), 400);
    ok(await donate(drive, 10));
    ok(await give(drive, 1));
    ok(await leave(drive, donor));
    ok(await join(drive, moderator), 201);
    const texts = await told(creator, 'goal-reached');
    assert.deepEqual(texts, [`All 2 places in "${drive.title}" are taken.`]);
  });

  test('a payment confirmed twice, or one over the goal, is told once', async () => {
    const drive = await makeDrive(MONEY, PEOPLE);
    const [first, second, late] = [
      await startPaying(drive, 900),
      await startPaying(drive, 800),
      await startPaying(drive, 700),
    ];
    await Promise.all(
      [first, first, second, second].map((one) =>
        t.paymentEvent('captured', one),
      ),
    );
    // The goal was already reached when this one arrives
    ok(await t.paymentEvent('captured', late));
    assert.equal((await reload(drive)).amountRaised, 2400);
    assert.equal((await told(creator, 'goal-reached')).length, 1);
  });

  test('a hidden drive is not said to stay open', async () => {
    const drive = await makeDrive(MONEY, PEOPLE);
    const made = await startPaying(drive, 1000);
    await t.Campaign.updateOne({ _id: drive._id }, { status: 'flagged' });
    ok(await t.paymentEvent('captured', made));
    assert.equal((await reload(drive)).amountRaised, 1000);
    assert.deepEqual(await told(creator, 'goal-reached'), []);
  });
});

describe('closing', () => {
  test('money and goods: when both are complete, in either order', async () => {
    const steps = [(drive) => donate(drive, 1000), (drive) => give(drive, 10)];
    for (const [first, second] of [steps, [...steps].reverse()]) {
      const drive = await makeDrive(MONEY, GOODS);
      ok(await first(drive));
      assert.equal(await statusOf(drive), 'active');
      ok(await second(drive));
      assert.equal(await statusOf(drive), 'closed');
      const texts = await told(creator, 'goal-reached');
      assert.equal(texts.length, 2);
      assert.match(texts[1], /everything it needed and is now closed/);
      await Notification.deleteMany();
    }
  });

  test('the last payment and the last item at the same moment', async () => {
    for (let i = 0; i < 5; i++) {
      const drive = await makeDrive(MONEY, GOODS);
      const made = await startPaying(drive, 1000);
      const pledged = await pledge(drive, 10);
      const answers = await Promise.all([
        t.paymentEvent('captured', made),
        collect(pledged),
        t.paymentEvent('captured', made),
      ]);
      answers.forEach((res) => ok(res));
      const { status, amountRaised, items } = await reload(drive);
      assert.deepEqual(
        [status, amountRaised, items[0].received],
        ['closed', 1000, 10],
      );
      const texts = await told(creator, 'goal-reached');
      const closed = texts.filter((text) => /now closed/.test(text));
      assert.deepEqual([texts.length, closed.length], [2, 1]);
      await Notification.deleteMany();
    }
  });

  test('one that looks for people never closes by itself', async () => {
    for (const parts of [
      [MONEY, GOODS, PEOPLE],
      [MONEY, PEOPLE],
      [GOODS, PEOPLE],
    ]) {
      const drive = await makeDrive(...parts);
      ok(await join(drive, helper), 201);
      ok(await join(drive, donor), 201);
      if (parts.includes(MONEY)) ok(await donate(drive, 1000));
      if (parts.includes(GOODS)) ok(await give(drive, 10));
      assert.equal(await statusOf(drive), 'active');
    }
  });

  test('one that got everything while it was reviewed closes when approved', async () => {
    const drive = await makeDrive(MONEY, GOODS);
    const made = await startPaying(drive, 1000);
    const pledged = await pledge(drive, 10);
    await t.Campaign.updateOne({ _id: drive._id }, { status: 'pending' });
    ok(await t.paymentEvent('captured', made));
    ok(await collect(pledged));
    assert.equal(await statusOf(drive), 'pending');
    const res = await t.request(
      'PATCH',
      `/admin/campaigns/${drive._id}/approve`,
      { as: moderator },
    );
    assert.equal(res.data.campaign.status, 'closed');
  });
});

describe('ending your own campaign', () => {
  const makeAll = async () => [
    await makeDrive(MONEY, GOODS, PEOPLE),
    await t.makeCampaign(creator),
    await t.makeCampaign(creator, { type: 'participation' }),
    await t.makeCampaign(creator, { type: 'goods-donation' }),
  ];

  test('works for every type, and is recorded', async () => {
    for (const campaign of await makeAll()) {
      const res = await end(campaign);
      ok(res);
      assert.equal(res.data.campaign.status, 'closed');
      assert.equal(res.data.campaign.moderationHistory, undefined);
      const { status, moderationHistory } = await reload(campaign);
      assert.equal(status, 'closed');
      const [{ action, from, to, by }] = moderationHistory;
      assert.deepEqual([action, from, to], ['close', 'active', 'closed']);
      assert.ok(by.equals(creator.id));
    }
  });

  test('only for the creator', async () => {
    const drive = await makeDrive(MONEY, PEOPLE);
    ok(await end(drive, null), 401);
    for (const as of [donor, moderator, await t.makeUser('admin')]) {
      ok(await end(drive, as), 403);
    }
    ok(await end({ slug: 'no-such-campaign' }), 404);
    assert.equal(await statusOf(drive), 'active');
    // Whoever may not see it isn't told that it exists
    await t.Campaign.updateOne({ _id: drive._id }, { status: 'pending' });
    ok(await end(drive, donor), 404);
  });

  test('only while it is active, and only once', async () => {
    const drive = await makeDrive(MONEY, PEOPLE);
    for (const status of ['pending', 'flagged', 'rejected', 'closed']) {
      await t.Campaign.updateOne({ _id: drive._id }, { status });
      const res = await end(drive);
      ok(res, 409);
      assert.match(res.json.message, /Only active campaigns can be ended/);
      assert.equal(await statusOf(drive), status);
    }
    await t.Campaign.updateOne({ _id: drive._id }, { status: 'active' });
    const answers = await Promise.all([1, 2, 3].map(() => end(drive)));
    assert.deepEqual(
      answers.map(({ status }) => status).sort(),
      [200, 409, 409],
    );
    assert.equal((await reload(drive)).moderationHistory.length, 1);
  });

  test('tells those who joined, and not the creator', async () => {
    const drive = await makeDrive(MONEY, PEOPLE);
    ok(await join(drive), 201);
    await Notification.deleteMany();
    ok(await end(drive));
    assert.deepEqual(await told(helper, 'joined-campaign-closed'), [
      `The organizer ended "${drive.title}".`,
    ]);
    assert.equal(await Notification.countDocuments(), 1);
  });

  test('nothing new comes in, but what was promised still counts', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    const made = await startPaying(drive, 1000);
    const pledged = await pledge(drive, 4);
    ok(await join(drive), 201);
    ok(await end(drive));

    ok(await order(drive, 10), 400);
    ok(await pledge(drive, 1), 400);
    ok(await join(drive, donor), 400);

    await Notification.deleteMany();
    ok(await t.paymentEvent('captured', made));
    ok(await collect(pledged));
    ok(await leave(drive));
    const { status, amountRaised, items, participantCount } =
      await reload(drive);
    assert.deepEqual(
      [status, amountRaised, items[0].received, participantCount],
      ['closed', 1000, 4, 0],
    );
    assert.deepEqual(await told(creator, 'goal-reached'), []);
  });
});

describe('finding drives', () => {
  const PLACE = { lng: 79.0882, lat: 21.1458 };
  const DRIVES = {
    'community-drive': ['all', 'mg', 'mp', 'gp'],
    fundraising: ['all', 'mg', 'mp', 'money'],
    'goods-donation': ['all', 'mg', 'gp', 'goods'],
    participation: ['all', 'mp', 'gp', 'people'],
  };
  const setUp = async () => {
    const ids = new Map();
    const add = async (name, making) =>
      ids.set((await making)._id.toString(), name);
    await add('all', makeDrive(MONEY, GOODS, PEOPLE));
    await add('mg', makeDrive(MONEY, GOODS));
    await add('mp', makeDrive(MONEY, PEOPLE));
    await add('gp', makeDrive(GOODS, PEOPLE));
    await add('money', t.makeCampaign(creator));
    await add('goods', t.makeCampaign(creator, { type: 'goods-donation' }));
    await add('people', t.makeCampaign(creator, { type: 'participation' }));
    return (campaigns) => campaigns.map(({ _id }) => ids.get(_id)).sort();
  };

  test('a type finds the drives that ask for the same, in every list', async () => {
    const names = await setUp();
    const list = (path, as) => (type) =>
      t.request('GET', type ? `${path}?type=${type}` : path, { as });
    for (const [path, open] of [
      ['/campaign', list('/campaign')],
      [
        '/campaign/nearby',
        (type) =>
          t.request('POST', '/campaign/nearby', { body: { ...PLACE, type } }),
      ],
      ['/admin/campaigns', list('/admin/campaigns', moderator)],
      ['/admin/campaigns/active', list('/admin/campaigns/active', moderator)],
    ]) {
      for (const [type, expected] of Object.entries(DRIVES)) {
        const res = await open(type);
        const found = names(res.data.campaigns);
        assert.deepEqual(found, [...expected].sort(), `${path} ${type}`);
        assert.equal(res.json.total, expected.length);
      }
      const nonsense = await open('nonsense');
      assert.equal(nonsense.json.total, 0);
      const all = await open();
      assert.equal(all.json.total, 7);
    }
  });

  test('together with other filters, and never hidden ones', async () => {
    await setUp();
    const hidden = await makeDrive(GOODS, PEOPLE);
    await t.Campaign.updateOne({ _id: hidden._id }, { status: 'pending' });
    const count = async (query) =>
      (await t.request('GET', `/campaign?type=goods-donation&${query}`)).json
        .total;
    assert.equal(await count(''), 4);
    assert.equal(await count('status=pending'), 0);
    assert.equal(await count('category=medical'), 0);
    assert.equal(await count('category=education'), 4);
    assert.equal(await count('amountNeeded[gte]=1'), 2);
  });
});

describe('"What can you give?"', () => {
  const find = async (offer) => {
    const res = await t.request('POST', '/offers/matches', {
      body: { lng: 79.0882, lat: 21.1458, ...offer },
    });
    ok(res);
    const { goods, fundraisers, events } = res.data;
    const describeCard = ({ _id, alsoTakes }) => [_id, alsoTakes];
    return {
      goods: goods.map(({ campaign }) => describeCard(campaign)),
      fundraisers: fundraisers.map(describeCard),
      events: events.map(describeCard),
    };
  };
  const rice = [{ quantity: 2, unit: 'kg', wanted: ['Rice'] }];

  test('a drive is listed once, with everything it can use', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    const id = drive._id.toString();
    for (const [offer, expected] of [
      [
        { items: rice, money: true, time: true },
        { goods: [[id, ['money', 'people']]] },
      ],
      [{ items: rice, time: true }, { goods: [[id, ['people']]] }],
      [{ items: rice }, { goods: [[id, undefined]] }],
      [{ money: true, time: true }, { fundraisers: [[id, ['people']]] }],
      [{ time: true }, { events: [[id, undefined]] }],
    ]) {
      assert.deepEqual(await find(offer), {
        goods: [],
        fundraisers: [],
        events: [],
        ...expected,
      });
    }
  });

  test('not with parts that are full or that it does not ask for', async () => {
    const [full, two] = [
      await makeDrive(MONEY, GOODS, PEOPLE, {
        amountRaised: 1000,
        participantCount: 2,
      }),
      await makeDrive(GOODS, PEOPLE),
    ];
    const everything = { items: rice, money: true, time: true };
    const { goods, fundraisers, events } = await find(everything);
    const takes = new Map(goods);
    assert.equal(takes.size, 2);
    assert.equal(takes.get(full._id.toString()), undefined);
    assert.deepEqual(takes.get(two._id.toString()), ['people']);
    assert.deepEqual([fundraisers, events], [[], []]);
  });

  test('a drive does not take the place of others', async () => {
    await makeDrive(MONEY, GOODS, PEOPLE);
    for (let i = 0; i < 7; i++) await t.makeCampaign(creator);
    const { goods, fundraisers } = await find({ items: rice, money: true });
    assert.deepEqual([goods.length, fundraisers.length], [1, 6]);
  });
});

describe('everything around it', () => {
  test('payout details can change only when it raises money', async () => {
    const next = { method: 'upi', upiId: 'other@bank' };
    const edit = ({ slug }) =>
      t.request('PATCH', `/campaign/${slug}`, {
        as: creator,
        body: { payoutDetails: next },
      });
    const [raises, doesNot] = [
      await makeDrive(MONEY, GOODS),
      await makeDrive(GOODS, PEOPLE),
    ];
    ok(await edit(raises));
    assert.equal((await reload(raises)).payoutDetails.upiId, 'other@bank');
    ok(await edit(doesNot), 422);
    assert.equal((await reload(doesNot)).payoutDetails, undefined);
  });

  test('its goals and type stay as they were created', async () => {
    const drive = await makeDrive(MONEY, GOODS);
    const res = await t.request('PATCH', `/campaign/${drive.slug}`, {
      as: creator,
      body: {
        title: 'A new title for the drive',
        type: 'fundraising',
        amountNeeded: 1,
        participantGoal: 5,
        items: [],
      },
    });
    ok(res);
    const { title, type, amountNeeded, participantGoal, items } =
      await reload(drive);
    assert.deepEqual(
      [title, type, amountNeeded, participantGoal, items.length],
      ['A new title for the drive', DRIVE, 1000, undefined, 1],
    );
  });

  test('my campaigns say what the creator has to do', async () => {
    await makeDrive(GOODS, PEOPLE);
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await pledge(drive, 2), 201);
    const { data } = await t.request('GET', '/campaign/my-campaigns', {
      as: creator,
    });
    assert.deepEqual(
      data.campaigns.map((one) => [one.hasPayoutDetails, one.openPledges]),
      [
        [true, 1],
        [undefined, 0],
      ],
    );
  });

  test('closing an account gives back a pledge and a place', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    const { _id } = (await pledge(drive, 10)).data.donation;
    ok(await join(drive, donor), 201);
    ok(await t.request('DELETE', '/users/deleteMe', { as: donor }), 204);
    assert.equal((await GoodsDonation.findById(_id)).status, 'cancelled');
    assert.equal((await reload(drive)).participantCount, 0);
    ok(await pledge(drive, 10, helper), 201);
  });

  test('the script finds and corrects every wrong total', async () => {
    const drive = await makeDrive(MONEY, GOODS, PEOPLE);
    ok(await donate(drive, 300));
    ok(await give(drive, 4));
    ok(await join(drive), 201);
    assert.deepEqual(await reconcile(), []);

    await t.Campaign.updateOne(
      { _id: drive._id },
      { amountRaised: 1, participantCount: 0, 'items.0.received': 9 },
    );
    const found = await reconcile({ fix: true });
    assert.deepEqual(
      found.map(({ field, stored, actual }) => [field, stored, actual]),
      [
        ['amountRaised', 1, 300],
        ['received Rice', 9, 4],
        ['participantCount', 0, 1],
      ],
    );
    assert.deepEqual(await reconcile(), []);
  });
});
