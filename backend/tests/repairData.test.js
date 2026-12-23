const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const repairData = require('../scripts/repairData');

let user;

before(() => t.start());
after(t.stop);
beforeEach(async () => {
  await Promise.all([
    t.User.collection.deleteMany({}),
    t.Campaign.collection.deleteMany({}),
    GoodsDonation.collection.deleteMany({}),
    Participation.collection.deleteMany({}),
  ]);
  user = await t.makeUser();
});

/** Store a campaign the way it looked before 7d, past the checks of today. */
const makeOld = async (fields, options) => {
  const { _id } = await t.makeCampaign(user, options);
  await t.Campaign.collection.updateOne({ _id }, { $set: fields });
  return _id;
};
const read = (_id) => t.Campaign.collection.findOne({ _id });
const changes = (rows) =>
  rows.map(({ field, before, after }) => [field, before, after]);

test('finds nothing to do when everything is fine', async () => {
  await t.makeCampaign(user, {
    title: 'Food & shelter <3 for all',
    coverImage: '/uploads/1-a.png',
    images: ['https://example.com/a.png'],
  });
  assert.deepEqual(await repairData(), []);
  assert.deepEqual(await repairData({ fix: true }), []);
});

test('makes the addresses of our own images relative', async () => {
  const own = 'http://localhost:8080/uploads/';
  const id = await makeOld({
    coverImage: `${own}1-a.png`,
    images: [
      `${own}2-b.jpeg`,
      'https://example.com/uploads/3-c.png',
      '/uploads/4-d.png',
      'http://127.0.0.1:8080/uploads/5-e.webp',
    ],
  });
  await t.User.collection.updateOne({}, { $set: { image: `${own}6-f.gif` } });

  assert.equal((await repairData({ fix: true })).length, 4);
  const saved = await read(id);
  assert.equal(saved.coverImage, '/uploads/1-a.png');
  assert.deepEqual(saved.images, [
    '/uploads/2-b.jpeg',
    'https://example.com/uploads/3-c.png',
    '/uploads/4-d.png',
    '/uploads/5-e.webp',
  ]);
  assert.equal((await t.User.findOne()).image, '/uploads/6-f.gif');
});

test('restores < and > everywhere they were changed', async () => {
  const id = await makeOld(
    {
      title: 'Food &lt;3 &amp; shelter',
      description: `&lt;b&gt;${'Long enough. '.repeat(5)}`,
      'location.address': 'Flat &lt;2&gt;',
      'items.0.name': 'Rice &gt;5kg',
      moderationHistory: [
        {
          action: 'flag',
          from: 'active',
          to: 'flagged',
          reason: 'a &lt; b',
          by: user.id,
          at: new Date(),
        },
      ],
    },
    { type: 'goods-donation' },
  );
  const bank = await makeOld({
    payoutDetails: {
      method: 'bank',
      accountHolderName: 'A &lt;B&gt;',
      accountNumber: '123456789',
      ifsc: 'HDFC0001234',
    },
  });
  await t.User.collection.updateOne({}, { $set: { name: 'A &lt;3 B' } });
  const pledge = await GoodsDonation.collection.insertOne({
    address: 'Near &lt;gate&gt;',
    items: [{ item: 'Rice &gt;5kg', quantity: 1 }],
  });

  await repairData({ fix: true });
  const saved = await read(id);
  // Only < and > were ever changed, so "&amp;" is what somebody typed
  assert.equal(saved.title, 'Food <3 &amp; shelter');
  assert.match(saved.description, /^<b>Long/);
  assert.equal(saved.location.address, 'Flat <2>');
  assert.equal(saved.items[0].name, 'Rice >5kg');
  assert.equal(saved.moderationHistory[0].reason, 'a < b');
  assert.equal((await read(bank)).payoutDetails.accountHolderName, 'A <B>');
  assert.equal((await t.User.findOne()).name, 'A <3 B');
  const savedPledge = await GoodsDonation.collection.findOne({
    _id: pledge.insertedId,
  });
  assert.equal(savedPledge.address, 'Near <gate>');
  assert.equal(savedPledge.items[0].item, 'Rice >5kg');
});

test('gives campaigns without a usable address a new one', async () => {
  const empty = await makeOld({ slug: '', title: 'गरीब बच्चों की मदद करें' });
  const reserved = await makeOld({
    slug: 'my-campaigns',
    title: 'My campaigns',
  });
  const missing = await makeOld({ title: 'Books for Rampur' });
  await t.Campaign.collection.updateOne(
    { _id: missing },
    { $unset: { slug: 1 } },
  );

  await repairData({ fix: true });
  assert.match((await read(empty)).slug, /^campaign-[a-z0-9]{8}$/);
  assert.equal((await read(reserved)).slug, 'my-campaigns-2');
  assert.equal((await read(missing)).slug, 'books-for-rampur');
});

test('frees what deactivated accounts still hold, and forgets erased campaigns', async () => {
  const [gone, here] = [
    await t.makeUser('user', { isDeleted: true }),
    await t.makeUser(),
  ];
  const goods = await t.makeCampaign(user, { type: 'goods-donation' });
  const drive = (fields) =>
    t.makeCampaign(user, {
      type: 'participation',
      participantCount: 2,
      ...fields,
    });
  const [open, closed, erased] = [
    await drive(),
    await drive({ status: 'closed' }),
    await drive(),
  ];
  const pledges = [];
  const places = [];
  for (const { id } of [gone, here]) {
    pledges.push(
      await GoodsDonation.create({
        donor: id,
        campaign: goods._id,
        address: 'Nagpur',
        items: [{ item: 'Rice', quantity: 1 }],
        preferredCollectionDate: new Date(Date.now() + 86400000),
      }),
    );
    for (const { _id } of [open, closed, erased]) {
      places.push(
        await Participation.create({ participant: id, campaign: _id }),
      );
    }
  }
  await t.Campaign.collection.deleteOne({ _id: erased._id });

  const [goneOpen, , goneErased, , , hereErased] = places;
  const expected = [
    [`GoodsDonation ${pledges[0].id}`, 'status', 'pledged', 'cancelled'],
    ...[goneOpen, goneErased, hereErased].map((place) => [
      `Participation ${place.id}`,
      'campaign',
      place.campaign.toString(),
      '(removed)',
    ]),
  ].sort();
  const rows = (report) =>
    report
      .map(({ record, field, before, after }) => [record, field, before, after])
      .sort();

  assert.deepEqual(rows(await repairData()), expected);
  assert.equal(await Participation.countDocuments(), 6);

  assert.deepEqual(rows(await repairData({ fix: true })), expected);
  const statuses = async () =>
    Promise.all(
      pledges.map(async ({ id }) => (await GoodsDonation.findById(id)).status),
    );
  assert.deepEqual(await statuses(), ['cancelled', 'pledged']);
  assert.equal(await Participation.countDocuments(), 3);
  assert.equal((await t.Campaign.findById(open._id)).participantCount, 1);
  assert.equal((await t.Campaign.findById(closed._id)).participantCount, 2);
  assert.deepEqual(await repairData(), []);
});

test('only reports without --fix, and is finished after one run', async () => {
  const id = await makeOld({ title: 'Food &lt;3 and shelter', slug: '' });
  const before = await read(id);

  const report = await repairData();
  assert.deepEqual(changes(report)[0], [
    'title',
    'Food &lt;3 and shelter',
    'Food <3 and shelter',
  ]);
  assert.equal(report.length, 2);
  assert.deepEqual(await read(id), before);

  assert.equal((await repairData({ fix: true })).length, 2);
  const after = await read(id);
  assert.deepEqual(after.updatedAt, before.updatedAt);
  assert.equal(after.status, before.status);
  assert.deepEqual(await repairData(), []);
});

test('never prints bank details', async () => {
  await makeOld({
    payoutDetails: {
      method: 'bank',
      accountHolderName: 'Secret &lt;Name&gt;',
      accountNumber: '123456789',
      ifsc: 'HDFC0001234',
    },
  });
  const report = await repairData();
  assert.equal(report.length, 1);
  assert.doesNotMatch(JSON.stringify(report), /Secret|123456789/);
});

test('leaves a record alone that was edited in the meantime', async () => {
  const id = await makeOld({ title: 'Food &lt;3 and shelter' });
  const real = t.Campaign.collection.updateOne;
  t.Campaign.collection.updateOne = async function (...args) {
    await real.call(this, { _id: id }, { $set: { title: 'Edited just now' } });
    return real.apply(this, args);
  };
  try {
    assert.deepEqual(await repairData({ fix: true }), []);
  } finally {
    t.Campaign.collection.updateOne = real;
  }
  assert.equal((await read(id)).title, 'Edited just now');
});
