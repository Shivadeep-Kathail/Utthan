const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const progress = require('../services/campaignProgress');
const { UNITS } = require('../utils/units');

const DAY = 86400000;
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

const goodsCampaign = (needed = { Rice: 10 }, fields = {}) =>
  t.makeCampaign(creator, {
    type: 'goods-donation',
    items: Object.entries(needed).map(([name, n]) => ({ name, needed: n })),
    ...fields,
  });

const pledgeBody = (items, fields = {}) => ({
  address: '12 Main Road, Nagpur',
  items: Object.entries(items).map(([item, quantity]) => ({ item, quantity })),
  preferredCollectionDate: new Date(Date.now() + 7 * DAY),
  ...fields,
});
const send = (campaign, body, as = donor) =>
  t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
    as,
    body,
  });
const pledge = async (campaign, items, as) => {
  const res = await send(campaign, pledgeBody(items), as);
  assert.equal(res.status, 201, res.text);
  return res.data.donation;
};
const patch = (path, as, body) =>
  t.request('PATCH', `/goods-donations/${path}`, { as, body });
const collect = ({ _id }, as = creator) => patch(`${_id}/collect`, as);
const cancel = ({ _id }, as = donor) => patch(`${_id}/cancel`, as);
const release = ({ _id }, as = creator) => patch(`${_id}/release`, as);

const received = async (campaign) => {
  const { items } = await t.Campaign.findById(campaign._id);
  return Object.fromEntries(items.map((i) => [i.name, i.received]));
};
const statusOf = async (Model, { _id }) => (await Model.findById(_id)).status;
/** As it is written in answers, or undefined. */
const collectedAtOf = async ({ _id }) =>
  (await GoodsDonation.findById(_id)).collectedAt?.toISOString();
const LONG_AGO = '2020-01-05T06:30:00.000Z';
/** Make a pledge look like it was made long ago. */
const age = ({ _id }) =>
  GoodsDonation.collection.updateOne(
    { _id: new t.mongoose.Types.ObjectId(String(_id)) },
    { $set: { preferredCollectionDate: new Date(Date.now() - 3 * DAY) } },
  );

describe('collecting', () => {
  test('simultaneous requests count a pledge once', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 3 });
    const results = await Promise.all([1, 2, 3, 4].map(() => collect(made)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409]);
    assert.deepEqual(await received(campaign), { Rice: 3 });
  });

  test('several pledges collected at once are all counted', async () => {
    const campaign = await goodsCampaign({ Rice: 20, Blankets: 10 });
    const made = [];
    for (let i = 0; i < 8; i++) {
      made.push(await pledge(campaign, { Rice: 2, Blankets: 1 }));
    }
    const results = await Promise.all(made.map((p) => collect(p)));
    assert.ok(results.every((r) => r.status === 200));
    assert.deepEqual(await received(campaign), { Rice: 16, Blankets: 8 });
  });

  test('the server saves when, once, and tells the donor and the creator', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 3 });
    assert.ok(!('collectedAt' in made));

    const start = Date.now();
    // Two clicks at the same moment, and one later. A date that is sent is ignored
    const collectWith = () =>
      patch(`${made._id}/collect`, creator, { collectedAt: LONG_AGO });
    const results = await Promise.all([collectWith(), collectWith()]);
    const end = Date.now();
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const { collectedAt } = results.find((r) => r.status === 200).data.donation;
    const time = new Date(collectedAt).getTime();
    assert.ok(time >= start && time <= end, collectedAt);
    assert.equal((await collectWith()).status, 409);
    assert.equal(await collectedAtOf(made), collectedAt);

    for (const [path, as] of [
      ['/goods-donations/my', donor],
      [`/goods-donations/campaigns/${campaign.slug}`, creator],
    ]) {
      const { donations } = (await t.request('GET', path, { as })).data;
      const listed = donations.find(({ _id }) => _id === made._id);
      assert.equal(listed.collectedAt, collectedAt, path);
    }
  });

  test('nobody can send the day of a collection', async () => {
    const campaign = await goodsCampaign();
    const sent = await send(
      campaign,
      pledgeBody({ Rice: 1 }, { collectedAt: LONG_AGO }),
    );
    assert.equal(sent.status, 201, sent.text);
    const made = sent.data.donation;
    assert.equal(await collectedAtOf(made), undefined);
    const edited = await patch(made._id, donor, {
      address: '7 Lake Road, Nagpur',
      collectedAt: LONG_AGO,
    });
    assert.equal(edited.status, 200, edited.text);
    assert.equal(await collectedAtOf(made), undefined);
  });

  test('released and cancelled pledges have no day of collection', async () => {
    const campaign = await goodsCampaign();
    for (const [end, as] of [
      ['release', creator],
      ['cancel', donor],
    ]) {
      const made = await pledge(campaign, { Rice: 1 });
      const res = await patch(`${made._id}/${end}`, as, {
        collectedAt: LONG_AGO,
      });
      assert.equal(res.status, 200, res.text);
      assert.ok(!('collectedAt' in res.data.donation), end);
      // It can't be collected any more either
      assert.equal((await collect(made)).status, 409);
      assert.equal(await collectedAtOf(made), undefined, end);
    }
  });

  test('works after the preferred date, and so does cancelling', async () => {
    const campaign = await goodsCampaign();
    const [first, second] = [
      await pledge(campaign, { Rice: 3 }),
      await pledge(campaign, { Rice: 2 }),
    ];
    await Promise.all([age(first), age(second)]);
    const collected = await collect(first);
    assert.equal(collected.status, 200, collected.text);
    assert.equal(collected.data.donation.status, 'collected');
    const cancelled = await cancel(second);
    assert.equal(cancelled.status, 200, cancelled.text);
    assert.equal(cancelled.data.donation.status, 'cancelled');
    assert.deepEqual(await received(campaign), { Rice: 3 });
  });

  test('collecting and cancelling at once: exactly one wins', async () => {
    for (let i = 0; i < 5; i++) {
      const campaign = await goodsCampaign();
      const made = await pledge(campaign, { Rice: 3 });
      const results = await Promise.all([collect(made), cancel(made)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const status = await statusOf(GoodsDonation, made);
      assert.deepEqual(await received(campaign), {
        Rice: status === 'collected' ? 3 : 0,
      });
    }
  });

  test('collecting while the donor edits counts what was saved', async () => {
    for (let i = 0; i < 5; i++) {
      const campaign = await goodsCampaign();
      const made = await pledge(campaign, { Rice: 3 });
      const [collected] = await Promise.all([
        collect(made),
        patch(made._id, donor, { items: [{ item: 'Rice', quantity: 5 }] }),
      ]);
      assert.equal(collected.status, 200);
      const saved = await GoodsDonation.findById(made._id);
      assert.equal(saved.status, 'collected');
      assert.deepEqual(await received(campaign), {
        Rice: saved.items[0].quantity,
      });
    }
  });

  test('the campaign closes when everything has been received', async () => {
    const campaign = await goodsCampaign({ Rice: 5, Blankets: 2 });
    const [rice, blankets] = [
      await pledge(campaign, { Rice: 5 }),
      await pledge(campaign, { Blankets: 2 }),
    ];
    await collect(rice);
    assert.equal(await statusOf(t.Campaign, campaign), 'active');
    await collect(blankets);
    assert.equal(await statusOf(t.Campaign, campaign), 'closed');
  });

  test('a flagged campaign that gets everything stays hidden until reinstated', async () => {
    const campaign = await goodsCampaign({ Rice: 5 });
    const made = await pledge(campaign, { Rice: 5 });
    await t.Campaign.updateOne({ _id: campaign._id }, { status: 'flagged' });
    assert.equal((await collect(made)).status, 200);
    assert.equal(await statusOf(t.Campaign, campaign), 'flagged');
    const res = await t.request(
      'PATCH',
      `/admin/campaigns/${campaign._id}/reinstate`,
      { as: admin },
    );
    assert.equal(res.data.campaign.status, 'closed');
  });

  test('only the creator can collect, and only the donor can change it', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 3 });
    const stranger = await t.makeUser();
    for (const as of [donor, stranger, admin]) {
      assert.equal((await collect(made, as)).status, 403);
    }
    for (const as of [creator, stranger, admin]) {
      assert.equal((await cancel(made, as)).status, 403);
      assert.equal((await patch(made._id, as, {})).status, 403);
    }
    for (const action of ['/collect', '/cancel', '']) {
      assert.equal((await patch(made._id + action)).status, 401);
      assert.equal((await patch(`x${action}`, donor)).status, 400);
      const missing = new t.mongoose.Types.ObjectId() + action;
      assert.equal((await patch(missing, donor)).status, 404);
    }
    assert.equal(await statusOf(GoodsDonation, made), 'pledged');
  });

  test('a finished pledge cannot change any more', async () => {
    const campaign = await goodsCampaign();
    const [done, dropped] = [
      await pledge(campaign, { Rice: 1 }),
      await pledge(campaign, { Rice: 1 }),
    ];
    await collect(done);
    await cancel(dropped);
    for (const made of [done, dropped]) {
      assert.equal((await collect(made)).status, 409);
      assert.equal((await cancel(made)).status, 409);
      const edit = await patch(made._id, donor, { address: 'Elsewhere' });
      assert.equal(edit.status, 409);
    }
    assert.deepEqual(await received(campaign), { Rice: 1 });
  });
});

describe('releasing', () => {
  test('the creator can give back items that were never handed over', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 10 });
    assert.equal((await send(campaign, pledgeBody({ Rice: 1 }))).status, 400);

    const res = await release(made);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.donation.status, 'released');
    assert.equal(await statusOf(GoodsDonation, made), 'released');
    assert.deepEqual(await received(campaign), { Rice: 0 });
    await pledge(campaign, { Rice: 10 }, admin);
  });

  test('nobody else can, and not when it is finished', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 1 });
    for (const as of [donor, admin]) {
      assert.equal((await release(made, as)).status, 403);
    }
    assert.equal(await statusOf(GoodsDonation, made), 'pledged');

    await release(made);
    for (const again of [release(made), collect(made), cancel(made)]) {
      const res = await again;
      assert.equal(res.status, 409);
      assert.match(res.json.message, /already released/);
    }
    const collected = await pledge(campaign, { Rice: 1 });
    await collect(collected);
    assert.equal((await release(collected)).status, 409);
    assert.deepEqual(await received(campaign), { Rice: 1 });
  });

  test('releasing, collecting and cancelling at once: exactly one wins', async () => {
    for (let i = 0; i < 5; i += 1) {
      const campaign = await goodsCampaign();
      const made = await pledge(campaign, { Rice: 2 });
      const results = await Promise.all([
        release(made),
        collect(made),
        cancel(made),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
      const collected = results[1].status === 200;
      assert.deepEqual(await received(campaign), { Rice: collected ? 2 : 0 });
    }
  });
});

describe('pledging', () => {
  test('simultaneous pledges never exceed what is needed', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    const results = await Promise.all(
      Array.from({ length: 12 }, () => send(campaign, pledgeBody({ Rice: 3 }))),
    );
    const count = (status) => results.filter((r) => r.status === status).length;
    assert.deepEqual([count(201), count(400)], [3, 9]);
  });

  test('pledged and received items both count towards the limit', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    await collect(await pledge(campaign, { Rice: 4 }));
    const open = await pledge(campaign, { Rice: 3 });
    const res = await send(campaign, pledgeBody({ Rice: 4 }));
    assert.equal(res.status, 400);
    assert.match(res.json.message, /Only 3 Rice/);
    await cancel(open);
    await pledge(campaign, { Rice: 6 });
    const full = await send(campaign, pledgeBody({ Rice: 1 }));
    assert.match(full.json.message, /Rice has been fully pledged/);
  });

  test('names with accents or in other scripts are limited too', async () => {
    const campaign = await goodsCampaign({ Éclairs: 5, चावल: 5 });
    await pledge(campaign, { éclairs: 4, चावल: 4 });
    for (const name of ['ÉCLAIRS', 'चावल']) {
      const res = await send(campaign, pledgeBody({ [name]: 2 }));
      assert.equal(res.status, 400, name);
    }
  });

  test('the campaign page says how much is already pledged', async () => {
    const campaign = await goodsCampaign({ Rice: 10, Dal: 5 });
    await pledge(campaign, { rice: 4 });
    await collect(await pledge(campaign, { Rice: 1 }));
    const res = await t.request('GET', `/campaign/${campaign.slug}`);
    assert.deepEqual(res.data.campaign.items, [
      { name: 'Rice', needed: 10, received: 1, pledged: 4 },
      { name: 'Dal', needed: 5, received: 0, pledged: 0 },
    ]);
  });

  test('the same item listed twice is added up', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    const items = (a, b) => [
      { item: 'Rice', quantity: a },
      { item: ' rice ', quantity: b },
    ];
    const tooMany = await send(
      campaign,
      pledgeBody({}, { items: items(6, 6) }),
    );
    assert.equal(tooMany.status, 400);
    const ok = await send(campaign, pledgeBody({}, { items: items(4, 5) }));
    assert.equal(ok.status, 201, ok.text);
    assert.deepEqual(
      ok.data.donation.items.map(({ item, quantity }) => [item, quantity]),
      [['Rice', 9]],
    );
  });

  test('incomplete or odd requests are a 400', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    const item = (quantity, name = 'Rice') => ({
      items: [{ item: name, quantity }],
    });
    const cases = [
      { items: undefined },
      { items: [] },
      { items: 'Rice' },
      { items: [null] },
      { items: [{}] },
      item(0),
      item(-1),
      item(1.5),
      item('2'),
      item(null),
      item(1, 'Gold'),
      item(1, { a: 1 }),
      { address: undefined },
      { address: '   ' },
      { address: { a: 1 } },
      { preferredCollectionDate: undefined },
      { preferredCollectionDate: null },
      { preferredCollectionDate: 'soon' },
      { preferredCollectionDate: new Date(Date.now() - DAY) },
    ];
    for (const fields of cases) {
      const res = await send(campaign, pledgeBody({ Rice: 1 }, fields));
      assert.equal(res.status, 400, `${JSON.stringify(fields)}: ${res.text}`);
    }
    assert.equal((await send(campaign)).status, 400);
    assert.equal(await GoodsDonation.countDocuments({ campaign }), 0);
  });

  test('only to live goods campaigns of someone else', async () => {
    const body = pledgeBody({ Rice: 1 });
    const own = await goodsCampaign();
    const res = await send(own, body, creator);
    assert.equal(res.status, 400);
    assert.match(res.json.message, /your own campaign/);
    assert.equal((await send(await t.makeCampaign(creator), body)).status, 400);
    assert.equal((await send({ slug: 'nothing-here' }, body)).status, 404);
    const deleted = await goodsCampaign(undefined, { isDeleted: true });
    assert.equal((await send(deleted, body)).status, 404);
    for (const [status, answer] of [
      ['pending', 404],
      ['flagged', 404],
      ['rejected', 404],
      ['closed', 400],
    ]) {
      const campaign = await goodsCampaign(undefined, { status });
      assert.equal((await send(campaign, body)).status, answer, status);
    }
  });

  test('the collection date can be at most 90 days ahead', async () => {
    const campaign = await goodsCampaign();
    const on = (days) => ({
      preferredCollectionDate: new Date(Date.now() + days * DAY),
    });
    // A day more than that is accepted, because of time zones
    const made = await send(campaign, pledgeBody({ Rice: 1 }, on(90.9)));
    assert.equal(made.status, 201, made.text);
    for (const days of [92, 365, 2912000]) {
      const refused = [
        await send(campaign, pledgeBody({ Rice: 1 }, on(days))),
        await patch(made.data.donation._id, donor, on(days)),
      ];
      for (const res of refused) {
        assert.equal(res.status, 400, res.text);
        assert.match(res.json.message, /at most 90 days/);
      }
    }
  });

  test('pledging does not look like an edit to moderators', async () => {
    const campaign = await goodsCampaign();
    const before = (await t.Campaign.findById(campaign._id)).updatedAt;
    await collect(await pledge(campaign, { Rice: 1 }));
    const after = (await t.Campaign.findById(campaign._id)).updatedAt;
    assert.equal(after.getTime(), before.getTime());
  });
});

describe('the list of my campaigns', () => {
  test('says how many pledges are waiting to be collected', async () => {
    const owner = await t.makeUser('user');
    const make = (fields) => t.makeCampaign(owner, fields);
    const [rice, empty, money] = [
      await make({ type: 'goods-donation' }),
      await make({ type: 'goods-donation' }),
      await make(),
    ];
    const [first, second] = [
      await pledge(rice, { Rice: 1 }),
      await pledge(rice, { Rice: 1 }),
      await pledge(rice, { Rice: 1 }),
      await pledge(rice, { Rice: 1 }),
    ];
    assert.equal((await collect(first, owner)).status, 200);
    assert.equal((await cancel(second)).status, 200);

    const list = async (as) => {
      const res = await t.request('GET', '/campaign/my-campaigns', { as });
      assert.equal(res.status, 200);
      return new Map(
        res.data.campaigns.map((c) => [String(c._id), c.openPledges]),
      );
    };
    const counts = await list(owner);
    assert.equal(counts.size, 3);
    assert.equal(counts.get(String(rice._id)), 2);
    assert.equal(counts.get(String(empty._id)), 0);
    assert.equal(counts.get(String(money._id)), undefined);
    assert.ok(!(await list(donor)).has(String(rice._id)));
  });

  test('visitors are not told', async () => {
    const campaign = await goodsCampaign();
    await pledge(campaign, { Rice: 1 });
    for (const path of [`/campaign/${campaign.slug}`, '/campaign']) {
      const res = await t.request('GET', path);
      assert.equal(res.status, 200);
      assert.doesNotMatch(res.text, /openPledges/);
    }
  });
});

describe('editing a pledge', () => {
  test('its own quantity does not count against it', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    const made = await pledge(campaign, { Rice: 6 });
    await pledge(campaign, { Rice: 2 });
    const edit = (quantity) =>
      patch(made._id, donor, { items: [{ item: 'rice', quantity }] });
    assert.equal((await edit(9)).status, 400);
    const res = await edit(8);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.donation.items[0].item, 'Rice');
    assert.equal((await edit(1.5)).status, 400);
  });

  test('two edits at once never exceed what is needed', async () => {
    const campaign = await goodsCampaign({ Rice: 10 });
    const made = [
      await pledge(campaign, { Rice: 1 }),
      await pledge(campaign, { Rice: 1 }),
    ];
    const results = await Promise.all(
      made.map(({ _id }) =>
        patch(_id, donor, { items: [{ item: 'Rice', quantity: 8 }] }),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  });

  test('the address can change after the preferred date, a new date must be ahead', async () => {
    const campaign = await goodsCampaign();
    const made = await pledge(campaign, { Rice: 1 });
    await age(made);
    const past = (await GoodsDonation.findById(made._id))
      .preferredCollectionDate;
    const same = await patch(made._id, donor, {
      address: ' 5 Lake Road ',
      preferredCollectionDate: past,
    });
    assert.equal(same.status, 200, same.text);
    assert.equal(same.data.donation.address, '5 Lake Road');
    for (const body of [
      { preferredCollectionDate: new Date(past.getTime() + 1000) },
      { preferredCollectionDate: 'soon' },
      { address: '' },
      { address: 5 },
      { items: [] },
    ]) {
      const res = await patch(made._id, donor, body);
      assert.equal(res.status, 400, `${JSON.stringify(body)}: ${res.text}`);
    }
    const next = new Date(Date.now() + DAY);
    const moved = await patch(made._id, donor, {
      preferredCollectionDate: next,
    });
    assert.equal(moved.status, 200, moved.text);
  });
});

test('a pledge is opened by its donor, the creator and admins only', async () => {
  const campaign = await goodsCampaign();
  const { _id } = await pledge(campaign, { Rice: 1 });
  const [moderator, stranger] = await Promise.all([
    t.makeUser('moderator'),
    t.makeUser(),
  ]);
  const open = async (as) => {
    const res = await t.request('GET', `/goods-donations/${_id}`, { as });
    return [res.status, res.data?.donation._id];
  };
  // The same people who may see the list of a campaign's pledges
  for (const person of [donor, creator, admin]) {
    assert.deepEqual(await open(person), [200, _id]);
  }
  for (const person of [moderator, stranger]) {
    assert.deepEqual(await open(person), [403, undefined]);
  }
});

test('the creator sees the newest pledges first', async () => {
  const campaign = await goodsCampaign();
  const ages = [2, 5, 1]; // in days, not in the order they are stored
  for (const days of ages) {
    const { _id } = await pledge(campaign, { Rice: days });
    await GoodsDonation.collection.updateOne(
      { _id: new t.mongoose.Types.ObjectId(String(_id)) },
      { $set: { createdAt: new Date(Date.now() - days * DAY) } },
    );
  }
  const path = `/goods-donations/campaigns/${campaign.slug}`;
  const { donations } = (await t.request('GET', path, { as: creator })).data;
  assert.deepEqual(
    donations.map(({ items }) => items[0].quantity),
    [1, 2, 5],
  );
});

describe('records and older data', () => {
  test('pledges survive their campaign', async () => {
    const person = await t.makeUser();
    const [deleted, erased] = [
      await goodsCampaign(undefined, { title: 'A deleted campaign' }),
      await goodsCampaign(undefined, { title: 'An erased campaign' }),
    ];
    const [first, second] = [
      await pledge(deleted, { Rice: 1 }, person),
      await pledge(erased, { Rice: 1 }, person),
    ];
    await t.Campaign.updateOne({ _id: deleted._id }, { isDeleted: true });
    await t.Campaign.deleteOne({ _id: erased._id });

    const mine = await t.request('GET', '/goods-donations/my', { as: person });
    assert.deepEqual(
      mine.data.donations.map(({ campaign }) => campaign),
      [
        null,
        {
          _id: deleted._id.toString(),
          title: 'A deleted campaign',
          slug: deleted.slug,
          status: 'deleted',
          isPublic: false,
        },
      ],
    );
    const view = (as) =>
      t.request('GET', `/goods-donations/${second._id}`, { as });
    assert.equal((await view(person)).status, 200);
    assert.equal((await view(creator)).status, 403);
    assert.equal((await collect(second)).status, 404);
    assert.equal((await cancel(first, person)).status, 200);
    assert.equal((await cancel(second, person)).status, 200);
  });

  test('an item name can only be listed once in a new campaign', async () => {
    const res = await t.request('POST', '/campaign', {
      as: creator,
      body: t.campaignBody({
        type: 'goods-donation',
        items: [
          { name: 'Rice', needed: 5 },
          { name: ' rice', needed: 3 },
        ],
      }),
    });
    assert.equal(res.status, 400, res.text);
    assert.match(res.json.message, /only once/);
  });

  test('goals must be whole numbers', async () => {
    for (const fields of [
      { type: 'goods-donation', items: [{ name: 'Rice', needed: 2.5 }] },
      { type: 'participation', participantGoal: 2.5 },
      { type: 'fundraising', amountNeeded: 100.5 },
    ]) {
      const res = await t.request('POST', '/campaign', {
        as: creator,
        body: t.campaignBody(fields),
      });
      assert.equal(res.status, 400, res.text);
      assert.match(res.json.message, /whole number/);
    }
  });

  test('campaigns saved before these rules can still be edited', async () => {
    const save = async (fields, set) => {
      const campaign = await t.makeCampaign(creator, fields);
      await t.Campaign.collection.updateOne(
        { _id: campaign._id },
        { $set: set },
      );
      return campaign;
    };
    const old = [
      await save(
        { type: 'goods-donation' },
        {
          items: [
            { name: 'Rice', needed: 2.5, received: 9 },
            { name: 'rice', needed: 3, received: 0 },
          ],
        },
      ),
      await save({ type: 'participation' }, { participantGoal: 2.5 }),
      await save({}, { amountNeeded: 100.5, amountRaised: 300 }),
    ];
    for (const campaign of old) {
      const res = await t.request('PATCH', `/campaign/${campaign.slug}`, {
        as: creator,
        body: { title: 'A completely new title' },
      });
      assert.equal(res.status, 200, res.text);
    }
  });
});

describe('units', () => {
  const create = (items) =>
    t.request('POST', '/campaign', {
      as: creator,
      body: t.campaignBody({ type: 'goods-donation', items }),
    });
  const inUnits = (items) =>
    t.makeCampaign(creator, { type: 'goods-donation', items });
  const textsTo = async (user) =>
    (await Notification.find({ recipient: user.id })).map(({ text }) => text);

  test('an item can say what its quantity counts', async () => {
    const res = await create(
      UNITS.map((unit) => ({ name: `Item in ${unit}`, needed: 5, unit })),
    );
    assert.equal(res.status, 201, res.text);
    const { slug, items } = res.data.campaign;
    assert.deepEqual(
      items.map(({ unit }) => unit),
      UNITS,
    );

    // The lists and the campaign page have it too
    await t.Campaign.updateOne({ slug }, { status: 'active' });
    const page = await t.request('GET', `/campaign/${slug}`);
    assert.deepEqual(page.data.campaign.items[1], {
      name: 'Item in kg',
      needed: 5,
      received: 0,
      unit: 'kg',
      pledged: 0,
    });
    const list = await t.request('GET', '/campaign?type=goods-donation');
    const listed = list.data.campaigns.find((one) => one.slug === slug);
    assert.equal(listed.items[1].unit, 'kg');
  });

  test('without one, nothing is made up', async () => {
    for (const unit of [undefined, null]) {
      const res = await create([{ name: 'Rice', needed: 5, unit }]);
      assert.equal(res.status, 201, res.text);
      assert.equal(res.data.campaign.items[0].unit ?? null, null);
    }
  });

  test('others are refused with a 400', async () => {
    for (const unit of ['tons', 'KG', '', 7, true, ['kg'], { a: 1 }]) {
      const res = await create([{ name: 'Rice', needed: 5, unit }]);
      assert.equal(res.status, 400, `${JSON.stringify(unit)}: ${res.text}`);
    }
    const { json } = await create([{ name: 'Rice', needed: 5, unit: 'tons' }]);
    assert.match(json.message, /must be one of: pieces, kg/);
  });

  test('a pledge has the unit of the campaign, whatever was sent', async () => {
    const campaign = await inUnits([
      { name: 'Rice', needed: 10, unit: 'kg' },
      { name: 'Soap', needed: 10 },
    ]);
    const res = await send(
      campaign,
      pledgeBody(
        {},
        {
          items: [
            { item: 'rice', quantity: 4, unit: 'packets' },
            { item: 'Soap', quantity: 2, unit: 'kg' },
          ],
        },
      ),
    );
    assert.equal(res.status, 201, res.text);
    const read = ({ items }) =>
      items.map(({ item, quantity, unit }) => [item, quantity, unit]);
    const expected = [
      ['Rice', 4, 'kg'],
      ['Soap', 2, undefined],
    ];
    assert.deepEqual(read(res.data.donation), expected);

    // Also after editing, and for both people who can see it
    const { _id } = res.data.donation;
    const edited = await patch(_id, donor, {
      items: [{ item: 'Rice', quantity: 5, unit: 'sets' }],
    });
    assert.deepEqual(read(edited.data.donation), [['Rice', 5, 'kg']]);
    for (const [path, as] of [
      ['/goods-donations/my', donor],
      [`/goods-donations/campaigns/${campaign.slug}`, creator],
    ]) {
      const { data } = await t.request('GET', path, { as });
      const found = data.donations.find((one) => one._id === _id);
      assert.deepEqual(read(found), [['Rice', 5, 'kg']]);
    }
  });

  test('messages and notifications say them', async () => {
    const campaign = await inUnits([
      { name: 'Rice', needed: 10, unit: 'kg' },
      { name: 'Milk', needed: 1, unit: 'litres' },
      { name: 'Soap', needed: 3, unit: 'pieces' },
      { name: 'Dal', needed: 3 },
    ]);
    const refusal = async (item, quantity) =>
      (await send(campaign, pledgeBody({ [item]: quantity }))).json.message;
    assert.equal(
      await refusal('Rice', 11),
      'Only 10 kg Rice can still be pledged.',
    );
    assert.equal(
      await refusal('Milk', 2),
      'Only 1 litre Milk can still be pledged.',
    );
    assert.equal(await refusal('Dal', 4), 'Only 3 Dal can still be pledged.');

    await pledge(campaign, { Rice: 4, Milk: 1, Soap: 2 });
    await pledge(campaign, { Dal: 1 });
    const texts = (await textsTo(creator)).join('\n');
    assert.match(texts, /pledged 4 kg Rice, 1 litre Milk, 2 × Soap for/);
    assert.match(texts, /pledged 1 × Dal for/);
  });

  test('live progress has them', async () => {
    const campaign = await inUnits([{ name: 'Rice', needed: 10, unit: 'kg' }]);
    assert.deepEqual((await progress.read(campaign._id)).items, [
      { name: 'Rice', needed: 10, received: 0, unit: 'kg', pledged: 0 },
    ]);
  });
});

test('looking up pledges uses an index', async () => {
  for (const filter of [
    { campaign: new t.mongoose.Types.ObjectId(), status: 'pledged' },
    { donor: new t.mongoose.Types.ObjectId() },
  ]) {
    const { queryPlanner } = await GoodsDonation.find(filter).explain();
    const plan = JSON.stringify(queryPlanner.winningPlan);
    assert.match(plan, /IXSCAN/);
    assert.doesNotMatch(plan, /COLLSCAN/);
  }
});
