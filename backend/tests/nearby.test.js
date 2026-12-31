const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const nearby = require('../services/nearbyCampaigns');

const PLACES = {
  Nagpur: [79.0882, 21.1458],
  Mumbai: [72.8777, 19.076],
  Pune: [73.8567, 18.5204],
  Wardha: [78.6022, 20.7453],
  Amravati: [77.7523, 20.9374],
  Delhi: [77.209, 28.6139],
  Agra: [78.0081, 27.1767],
};
const SECRET_UPI = 'secret-payout@testbank';
let creator, donor, moderator, admin;

const at = (place) => ({
  type: 'Point',
  coordinates: PLACES[place] ?? place,
  address: typeof place === 'string' ? place : 'Somewhere',
});
const make = (title, place, fields = {}) =>
  t.makeCampaign(creator, { title, location: at(place), ...fields });

const searchAt = (body, as) =>
  t.request('POST', '/campaign/nearby', { as, body });
const search = (place, params = {}, as) => {
  const [lng, lat] = PLACES[place];
  return searchAt({ lng, lat, ...params }, as);
};
const find = async (...args) => {
  const res = await search(...args);
  assert.equal(res.status, 200, res.text);
  return res.data.campaigns;
};
const titles = async (...args) =>
  (await find(...args)).map(({ title }) => title);

before(async () => {
  await t.start();
  [creator, donor, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Creator' }),
    t.makeUser(),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
  await make('Books in Nagpur', 'Nagpur', {
    amountRaised: 250,
    payoutDetails: { method: 'upi', upiId: SECRET_UPI },
  });
  await make('Clean up Wardha', 'Wardha', {
    type: 'participation',
    category: 'environment',
  });
  await make('Rice for Amravati', 'Amravati', { type: 'goods-donation' });
  await make('A school in Pune', 'Pune');
  await make('A clinic in Agra', 'Agra', { category: 'medical' });
  for (const status of ['pending', 'flagged', 'rejected', 'closed']) {
    await make(`Nagpur, but ${status}`, 'Nagpur', { status });
  }
  await make('Nagpur, but deleted', 'Nagpur', { isDeleted: true });
});
after(t.stop);

describe('distance', () => {
  // In km, from Vincenty's formula on the WGS84 ellipsoid
  const isClose = (actual, expected) =>
    assert.ok(
      Math.abs(actual - expected) / expected < 0.01,
      `${actual} km instead of ${expected} km`,
    );

  for (const [from, title, expected] of [
    ['Nagpur', 'Clean up Wardha', 67.24],
    ['Nagpur', 'Rice for Amravati', 140.76],
    ['Mumbai', 'A school in Pune', 120.14],
    ['Delhi', 'A clinic in Agra', 177.64],
  ]) {
    test(`${from} to "${title}"`, async () => {
      const campaigns = await find(from, { radius: 200 });
      isClose(campaigns.find((c) => c.title === title).distance, expected);
    });
  }

  // Further than visitors can search
  test('Mumbai to Nagpur', async () => {
    const [lng, lat] = PLACES.Mumbai;
    const { results } = await nearby.find({ lng, lat, radius: 700 }, ['title']);
    const { distance } = results.find(
      ({ campaign }) => campaign.title === 'Books in Nagpur',
    );
    isClose(distance, 688.61);
  });

  test('is zero at the same place', async () => {
    assert.equal((await find('Nagpur'))[0].distance, 0);
  });

  test('works across the 180th meridian', async () => {
    const campaign = await make('An island far away', [179.99, 0]);
    const res = await searchAt({ lng: -179.99, lat: 0 });
    const [found] = res.data.campaigns;
    assert.equal(found.title, 'An island far away');
    isClose(found.distance, 2.23);
    await campaign.deleteOne();
  });
});

describe('results', () => {
  test('nearest first, only within the radius', async () => {
    assert.deepEqual(await titles('Nagpur', { radius: 200 }), [
      'Books in Nagpur',
      'Clean up Wardha',
      'Rice for Amravati',
    ]);
    assert.deepEqual(await titles('Nagpur', { radius: 68 }), [
      'Books in Nagpur',
      'Clean up Wardha',
    ]);
    assert.deepEqual(await titles('Nagpur', { radius: 67 }), [
      'Books in Nagpur',
    ]);
    assert.deepEqual(await titles('Delhi', { radius: 100 }), []);
  });

  test('the radius is 25 km when it is left out or empty', async () => {
    const near = await make('Inside of 25 km', [79.0882, 21.3658]); // 24.4 km
    const far = await make('Outside of 25 km', [79.0882, 21.3758]); // 25.5 km
    for (const params of [{}, { radius: '' }]) {
      assert.deepEqual(await titles('Nagpur', params), [
        'Books in Nagpur',
        'Inside of 25 km',
      ]);
    }
    await Promise.all([near.deleteOne(), far.deleteOne()]);
  });

  test('only active campaigns, whoever asks and whatever they ask', async () => {
    for (const as of [undefined, donor, creator, moderator, admin]) {
      for (const params of [
        {},
        { status: 'pending' },
        { status: 'closed' },
        { isDeleted: 'true' },
      ]) {
        assert.deepEqual(await titles('Nagpur', params, as), [
          'Books in Nagpur',
        ]);
      }
    }
  });

  test('type and category narrow them', async () => {
    const near = (params) => titles('Nagpur', { radius: 200, ...params });
    assert.deepEqual(await near({ type: 'goods-donation' }), [
      'Rice for Amravati',
    ]);
    assert.deepEqual(await near({ category: 'environment' }), [
      'Clean up Wardha',
    ]);
    assert.deepEqual(
      await near({ type: 'fundraising', category: 'environment' }),
      [],
    );
    assert.equal((await near({ type: '', category: '' })).length, 3);
  });

  test('have what a card needs, and nothing private', async () => {
    const res = await search('Nagpur', { fields: 'payoutDetails' });
    const [campaign] = res.data.campaigns;
    assert.equal(campaign.fundingProgress, 25);
    assert.deepEqual(campaign.creator, { _id: creator.id, name: 'Creator' });
    assert.equal(campaign.slug, 'books-in-nagpur');
    assert.equal(campaign.location.address, 'Nagpur');
    assert.doesNotMatch(
      res.text,
      /payoutDetails|secret-payout|moderationHistory|isDeleted|pledgeLock|@/,
    );
  });

  test('bank details are not even read from the database', async () => {
    const [lng, lat] = PLACES.Nagpur;
    const { results } = await nearby.find({ lng, lat, radius: 1 }, ['title']);
    assert.equal(results[0].campaign.title, 'Books in Nagpur');
    assert.equal(results[0].campaign.payoutDetails, undefined);
  });

  test('at most the 100 nearest, with the full number', async () => {
    const extra = await t.Campaign.insertMany(
      Array.from({ length: 104 }, (_, i) => ({
        ...t.campaignBody({ location: at([10, 50 + i / 1000]) }),
        slug: `many-${i}`,
        creator: creator.id,
        status: 'active',
      })),
    );
    const res = await searchAt({ lng: 10, lat: 50 });
    assert.deepEqual([res.json.results, res.json.total], [100, 104]);
    const slugs = res.data.campaigns.map(({ slug }) => slug);
    assert.deepEqual(
      slugs,
      Array.from({ length: 100 }, (_, i) => `many-${i}`),
    );
    await t.Campaign.deleteMany({ _id: { $in: extra.map((c) => c._id) } });
  });

  test('campaigns at the same place keep one order, newest first', async () => {
    const first = await make('The older of two', [20, 20]);
    const second = await make('The newer of two', [20, 20]);
    for (let i = 0; i < 5; i++) {
      const res = await searchAt({ lng: 20, lat: 20 });
      assert.deepEqual(
        res.data.campaigns.map(({ title }) => title),
        ['The newer of two', 'The older of two'],
      );
    }
    await Promise.all([first.deleteOne(), second.deleteOne()]);
  });
});

describe('input', () => {
  for (const body of [
    undefined,
    {},
    { lng: 79 },
    { lat: 21 },
    { lng: '', lat: '' },
    { lng: ' ', lat: 21 },
    { lng: 79, lat: 'abc' },
    { lng: '79,1', lat: 21 },
    { lng: 181, lat: 21 },
    { lng: -180.01, lat: 21 },
    { lng: 79, lat: 90.01 },
    { lng: 79, lat: -91 },
    { lng: 'NaN', lat: 21 },
    { lng: 'Infinity', lat: 21 },
    { lng: [79, 80], lat: 21 },
    { lng: { a: 79 }, lat: 21 },
    { lng: null, lat: 21 },
    { lng: true, lat: 21 },
  ]) {
    test(`location ${JSON.stringify(body)} is refused`, async () => {
      assert.equal((await searchAt(body)).status, 400);
    });
  }

  for (const radius of [0, '0', 0.9, 200.1, -5, 'abc', '1e9', ' ', null]) {
    test(`radius ${JSON.stringify(radius)} is refused`, async () => {
      const res = await searchAt({ lng: 79, lat: 21, radius });
      assert.equal(res.status, 400);
      assert.match(res.json.message, /between 1 and 200 km/);
    });
  }

  test('the edges of what is allowed work', async () => {
    for (const body of [
      { lng: 180, lat: 90, radius: 200 },
      { lng: -180, lat: -90, radius: 1 },
      { lng: 0, lat: 0, radius: 12.5 },
      { lng: '0', lat: '0', radius: '12.5' },
    ]) {
      assert.equal((await searchAt(body)).status, 200, JSON.stringify(body));
    }
  });

  // Then the place would be in the address
  test('it is never a GET', async () => {
    const res = await t.request('GET', '/campaign/nearby?lng=79&lat=21');
    assert.equal(res.status, 404);
  });
});

test('a location is never logged or kept by the browser', async (context) => {
  const logs = ['log', 'info', 'warn', 'error'].map((name) =>
    context.mock.method(console, name, () => {}),
  );
  const res = await search('Nagpur');
  await searchAt({ lng: 79.0882, lat: 999 });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(
    logs.flatMap(({ mock }) => mock.calls),
    [],
  );
});

test('a campaign called "Nearby" still has its own page', async () => {
  const campaign = await make('Nearby     ...', 'Delhi');
  assert.notEqual(campaign.slug, 'nearby');
  const res = await t.request('GET', `/campaign/${campaign.slug}`);
  assert.equal(res.data.campaign.title, 'Nearby     ...');
  await campaign.deleteOne();
});
