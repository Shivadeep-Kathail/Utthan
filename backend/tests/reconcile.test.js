const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const reconcile = require('../scripts/reconcile');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');

let creator, people;

before(async () => {
  await t.start();
  creator = await t.makeUser();
  people = await Promise.all([1, 2, 3].map(() => t.makeUser()));
});
after(t.stop);

const totals = async ({ _id }) => {
  const saved = await t.Campaign.findById(_id);
  return {
    status: saved.status,
    amountRaised: saved.amountRaised,
    participantCount: saved.participantCount,
    received: saved.items.map((item) => item.received),
  };
};

test('finds nothing after busy, normal use', async () => {
  const [money, drive, goods] = await Promise.all([
    t.makeCampaign(creator, { title: 'Money campaign', amountNeeded: 60 }),
    t.makeCampaign(creator, {
      title: 'Cleanup drive',
      type: 'participation',
      participantGoal: 2,
    }),
    t.makeCampaign(creator, {
      title: 'Rice collection',
      type: 'goods-donation',
    }),
  ]);

  const donate = async (person, amount) => {
    const { data } = await t.createOrder(person, money, amount);
    await Promise.all([
      t.paymentEvent('failed', data.order, { id: `x_${data.order.id}` }),
      t.verifyPayment(person, data.order),
      t.paymentEvent('captured', data.order),
    ]);
  };
  const pledgeAndCollect = async (person) => {
    const { data } = await t.request(
      'POST',
      `/goods-donations/campaigns/${goods.slug}`,
      {
        as: person,
        body: {
          address: 'Nagpur',
          items: [{ item: 'rice', quantity: 2 }],
          preferredCollectionDate: new Date(Date.now() + 86400000),
        },
      },
    );
    await Promise.all(
      [1, 2].map(() =>
        t.request('PATCH', `/goods-donations/${data.donation._id}/collect`, {
          as: creator,
        }),
      ),
    );
  };
  const joinAndLeave = async (person) => {
    const path = `/campaign/${drive.slug}`;
    await t.request('POST', `${path}/join`, { as: person });
    await t.request('DELETE', `${path}/leave`, { as: person });
    await t.request('POST', `${path}/join`, { as: person });
  };

  await Promise.all(
    people.flatMap((person) => [
      donate(person, 20),
      pledgeAndCollect(person),
      joinAndLeave(person),
    ]),
  );
  assert.deepEqual(await reconcile(), []);
  assert.deepEqual((await totals(money)).amountRaised, 60);
  assert.equal((await totals(money)).status, 'closed');
  assert.equal((await totals(drive)).participantCount, 2);
  assert.deepEqual((await totals(goods)).received, [6]);
});

describe('wrong totals', () => {
  let money, drive, goods, short;

  before(async () => {
    [money, drive, goods, short] = await Promise.all([
      t.makeCampaign(creator, { title: 'Counted twice', amountRaised: 80 }),
      t.makeCampaign(creator, {
        title: 'Wrong participants',
        type: 'participation',
        participantCount: 5,
      }),
      t.makeCampaign(creator, {
        title: 'Collected three times',
        type: 'goods-donation',
        items: [
          { name: 'Rice', needed: 10, received: 9 },
          { name: 'Dal', needed: 10, received: 1 },
        ],
      }),
      t.makeCampaign(creator, { title: 'Lost a payment', amountNeeded: 50 }),
    ]);
    const donation = (campaign, amount, status, id) => ({
      donor: people[0].id,
      campaign: campaign._id,
      amount,
      status,
      razorpayOrderId: id,
      razorpayPaymentId: `p${id}`,
    });
    await t.Donation.create([
      donation(money, 40, 'captured', 'r1'),
      donation(money, 7, 'created', 'r2'),
      donation(money, 7, 'failed', 'r3'),
      donation(short, 50, 'captured', 'r4'),
    ]);
    await Participation.create({
      campaign: drive._id,
      participant: people[0].id,
    });
    const pledge = (item, quantity, status) => ({
      donor: people[0].id,
      campaign: goods._id,
      address: 'Nagpur',
      items: [{ item, quantity }],
      status,
      preferredCollectionDate: new Date(),
    });
    await GoodsDonation.create([
      pledge('rice', 3, 'collected'),
      pledge('Dal', 1, 'collected'),
      pledge('Dal', 2, 'pledged'),
    ]);
  });

  test('are reported without changing anything', async () => {
    const all = [money, drive, goods, short];
    const before = await Promise.all(all.map(totals));
    const found = await reconcile();
    assert.deepEqual(
      found.map((d) => [d.campaign, d.field, d.stored, d.actual]).sort(),
      [
        [goods.slug, 'received Rice', 9, 3],
        [money.slug, 'amountRaised', 80, 40],
        [drive.slug, 'participantCount', 5, 1],
        [short.slug, 'amountRaised', 0, 50],
      ].sort(),
    );
    assert.deepEqual(await Promise.all(all.map(totals)), before);
  });

  test('are corrected with fix, and a second run finds nothing', async () => {
    assert.equal((await reconcile({ fix: true })).length, 4);
    assert.deepEqual(await reconcile(), []);
    assert.equal((await totals(money)).amountRaised, 40);
    assert.equal((await totals(drive)).participantCount, 1);
    assert.deepEqual((await totals(goods)).received, [3, 1]);
    // It has reached its goal, so it closes
    assert.deepEqual(
      [(await totals(short)).amountRaised, (await totals(short)).status],
      [50, 'closed'],
    );
  });
});
