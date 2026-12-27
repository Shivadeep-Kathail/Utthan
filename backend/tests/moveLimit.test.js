const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

const TOO_FAR = 'Choose a place within 10 km of the original location.';
const START = t.campaignBody().location.coordinates;
const MUMBAI = [72.8777, 19.076];

let creator, stranger, moderator, admin;

before(async () => {
  await t.start();
  [creator, stranger, moderator, admin] = await Promise.all([
    t.makeUser(),
    t.makeUser(),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
after(t.stop);

/** So many kilometres from a place. One degree north is always as far. */
const KM_PER_DEGREE = (6371 * Math.PI) / 180;
const north = (km, [lng, lat] = START) => [lng, lat + km / KM_PER_DEGREE];
const east = (km, [lng, lat] = START) => [
  lng + km / (KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
  lat,
];

const edit = (campaign, body, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });
const move = (campaign, coordinates, as) =>
  edit(
    campaign,
    { location: { type: 'Point', coordinates, address: 'Somewhere else' } },
    as,
  );
const act = (campaign, action, as = moderator) =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as,
    body: { reason: 'The description does not match the photos.' },
  });
const read = async ({ _id }) => {
  const saved = await t.Campaign.collection.findOne({ _id });
  return {
    ...saved,
    place: saved.location.coordinates,
    original: saved.originalLocation,
  };
};
const refuses = async (campaign, coordinates) => {
  const before = await read(campaign);
  const res = await move(campaign, coordinates);
  assert.equal(res.status, 422, res.text);
  assert.equal(res.json.message, TOO_FAR);
  assert.deepEqual(await read(campaign), before);
};
const allows = async (campaign, coordinates, as) => {
  const res = await move(campaign, coordinates, as);
  assert.equal(res.status, 200, res.text);
  assert.deepEqual((await read(campaign)).place, coordinates);
};

/** One that a moderator approved like on the website. */
const makeApproved = async (fields) => {
  const campaign = await t.makeCampaign(creator, {
    status: 'pending',
    ...fields,
  });
  assert.equal((await act(campaign, 'approve')).status, 200);
  return campaign;
};

describe('the original place', () => {
  test('is saved with the first approval, and later ones keep it', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    assert.equal((await read(campaign)).original, undefined);
    await act(campaign, 'approve');
    assert.deepEqual((await read(campaign)).original, START);

    const next = north(5);
    await allows(campaign, next);
    await edit(campaign, { title: 'A completely different title' });
    assert.equal((await read(campaign)).status, 'pending');
    assert.equal((await act(campaign, 'approve')).status, 200);
    const saved = await read(campaign);
    assert.equal(saved.status, 'active');
    assert.deepEqual(saved.place, next);
    assert.deepEqual(saved.original, START);
  });

  test('is not saved by a rejection, nor by lifting a flag', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await act(campaign, 'reject');
    assert.equal((await read(campaign)).original, undefined);

    const flagged = await makeApproved();
    await allows(flagged, north(3));
    await act(flagged, 'flag');
    assert.equal((await act(flagged, 'reinstate')).status, 200);
    assert.deepEqual((await read(flagged)).original, START);
  });

  test('is the approved one when it is moved at the same moment', async () => {
    for (let i = 0; i < 15; i++) {
      const campaign = await t.makeCampaign(creator, { status: 'pending' });
      const [moved] = await Promise.all([
        move(campaign, MUMBAI),
        act(campaign, 'approve'),
      ]);
      assert.ok([200, 409, 422].includes(moved.status), moved.text);
      const { status, place, original } = await read(campaign);
      if (status === 'active') assert.deepEqual(original, place);
      else assert.equal(original, undefined);
    }
  });
});

describe('how far a creator can move an approved campaign', () => {
  test('just inside 10 km is fine, and just outside is not', async () => {
    for (const direction of [north, east]) {
      for (const sign of [1, -1]) {
        const campaign = await makeApproved();
        await refuses(campaign, direction(sign * 10.01));
        await allows(campaign, direction(sign * 9.99));
        assert.equal((await read(campaign)).status, 'active');
      }
    }
  });

  test('many small moves do not add up to a big one', async () => {
    const campaign = await makeApproved();
    for (const km of [3, 6, 9]) await allows(campaign, north(km));
    // Only 3 km from where it is now
    await refuses(campaign, north(12));
    // 18 km from where it is now, but near the original place
    await allows(campaign, north(-9));
  });

  test('nothing else is saved either when it is too far', async () => {
    const campaign = await makeApproved();
    const res = await edit(campaign, {
      title: 'A completely different title',
      payoutDetails: { method: 'upi', upiId: 'other@testbank' },
      location: { coordinates: MUMBAI, address: 'Mumbai' },
    });
    assert.equal(res.status, 422);
    assert.equal(res.json.message, TOO_FAR);
    const saved = await read(campaign);
    assert.equal(saved.title, campaign.title);
    assert.equal(saved.status, 'active');
    assert.equal(saved.payoutDetails.upiId, campaign.payoutDetails.upiId);
    assert.deepEqual(saved.place, START);
  });

  test('a campaign that waits for another review has the same limit', async () => {
    const campaign = await makeApproved();
    await edit(campaign, { title: 'A completely different title' });
    assert.equal((await read(campaign)).status, 'pending');
    await refuses(campaign, MUMBAI);
    await allows(campaign, north(9.99));
  });

  test('so has one that was rejected after it had been approved', async () => {
    const campaign = await makeApproved();
    await edit(campaign, { title: 'A completely different title' });
    assert.equal((await act(campaign, 'reject')).status, 200);
    await refuses(campaign, MUMBAI);
    assert.equal((await read(campaign)).status, 'rejected');
    await allows(campaign, north(9.99));
    assert.equal((await read(campaign)).status, 'pending');
  });

  test('so has a deleted one after it was restored', async () => {
    const campaign = await makeApproved();
    const path = `/campaign/${campaign.slug}`;
    const { status } = await t.request('DELETE', path, { as: creator });
    assert.equal(status, 204);
    assert.equal((await act(campaign, 'restore', admin)).status, 200);
    const saved = await read(campaign);
    assert.equal(saved.status, 'pending');
    assert.deepEqual(saved.original, START);
    await refuses(campaign, MUMBAI);
    await allows(campaign, north(9.99));
  });

  test('before the first approval there is no limit', async () => {
    for (const status of ['pending', 'rejected']) {
      const campaign = await t.makeCampaign(creator, { status });
      await allows(campaign, MUMBAI);
      await allows(campaign, START);
      assert.equal((await read(campaign)).original, undefined);
    }
  });

  test('a place that is none is still a 400', async () => {
    const campaign = await makeApproved();
    for (const coordinates of [[200, 100], [79], ['here', 'there']]) {
      const res = await move(campaign, coordinates);
      assert.equal(res.status, 400, JSON.stringify(coordinates) + res.text);
    }
    assert.deepEqual((await read(campaign)).place, START);
  });
});

describe('an admin', () => {
  test('can move it anywhere, and that is the original place from then on', async () => {
    const campaign = await makeApproved();
    await allows(campaign, MUMBAI, admin);
    assert.deepEqual((await read(campaign)).original, MUMBAI);
    await refuses(campaign, START);
    await allows(campaign, north(9.99, MUMBAI));
  });

  test('does not change the original place with another address or title', async () => {
    const campaign = await makeApproved();
    const next = north(5);
    await allows(campaign, next);
    assert.equal((await move(campaign, next, admin)).status, 200);
    const other = { coordinates: next, address: 'Its full address' };
    assert.equal(
      (await edit(campaign, { location: other }, admin)).status,
      200,
    );
    await edit(campaign, { title: 'A completely different title' }, admin);
    const saved = await read(campaign);
    assert.equal(saved.location.address, 'Its full address');
    assert.deepEqual(saved.original, START);
  });

  test('gives a campaign no limit that was never approved', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await allows(campaign, MUMBAI, admin);
    assert.equal((await read(campaign)).original, undefined);
    await allows(campaign, START);
  });

  test('has the limit too on a campaign of their own', async () => {
    const campaign = await t.makeCampaign(admin);
    const res = await move(campaign, MUMBAI, admin);
    assert.equal(res.status, 422);
    assert.equal(res.json.message, TOO_FAR);
  });

  test('moving it at the same moment cannot be overtaken', async () => {
    for (let i = 0; i < 15; i++) {
      const campaign = await t.makeCampaign(creator);
      const [own, other] = await Promise.all([
        move(campaign, north(9)),
        move(campaign, MUMBAI, admin),
      ]);
      assert.ok([200, 409, 422].includes(own.status), own.text);
      assert.ok([200, 409].includes(other.status), other.text);
      const { place, original } = await read(campaign);
      assert.deepEqual(original, other.status === 200 ? MUMBAI : START);
      if (other.status === 200) assert.deepEqual(place, MUMBAI);
    }
  });
});

describe('originalLocation in a request', () => {
  test('is ignored when a campaign is created', async () => {
    const res = await t.request('POST', '/campaign', {
      as: creator,
      body: t.campaignBody({ originalLocation: MUMBAI }),
    });
    assert.equal(res.status, 201, res.text);
    const { _id } = await t.Campaign.findOne({ slug: res.data.campaign.slug });
    assert.equal((await read({ _id })).original, undefined);
  });

  test('is ignored when it is edited, by its creator and by an admin', async () => {
    const campaign = await makeApproved();
    for (const as of [creator, admin]) {
      const alone = await edit(campaign, { originalLocation: MUMBAI }, as);
      assert.equal(alone.status, 422);
      assert.notEqual(alone.json.message, TOO_FAR);
      const same = { ...t.campaignBody().location, originalLocation: MUMBAI };
      const withOthers = { originalLocation: MUMBAI, location: same };
      assert.equal((await edit(campaign, withOthers, as)).status, 200);
      assert.deepEqual((await read(campaign)).original, START);
    }
    const far = { coordinates: MUMBAI, address: 'Mumbai' };
    const both = await edit(campaign, {
      originalLocation: MUMBAI,
      location: far,
    });
    assert.equal(both.status, 422);
    assert.equal(both.json.message, TOO_FAR);
  });
});

describe('who gets the original place', () => {
  test('only its creator and admins, with the limit', async () => {
    const campaign = await makeApproved();
    const path = `/campaign/${campaign.slug}`;
    for (const as of [creator, admin]) {
      const { data } = await t.request('GET', path, { as });
      assert.deepEqual(data.campaign.originalLocation, START);
      assert.equal(data.campaign.maxMoveKm, 10);
      const saved = await move(campaign, START, as);
      assert.deepEqual(saved.data.campaign.originalLocation, START);
    }
    for (const as of [undefined, stranger, moderator]) {
      const res = await t.request('GET', path, { as });
      assert.equal(res.status, 200);
      assert.doesNotMatch(res.text, /originalLocation|maxMoveKm/);
    }
  });

  test('nobody before the first approval', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    for (const as of [creator, admin]) {
      const path = `/campaign/${campaign.slug}`;
      const res = await t.request('GET', path, { as });
      assert.equal(res.status, 200);
      assert.doesNotMatch(res.text, /originalLocation|maxMoveKm/);
    }
  });

  test('no list, and no answer to a moderator', async () => {
    const campaign = await makeApproved();
    const [lng, lat] = START;
    const answers = [
      await t.request('GET', '/campaign?limit=50'),
      await t.request(
        'GET',
        `/campaign/nearby?lng=${lng}&lat=${lat}&radius=25`,
      ),
      await t.request('GET', '/campaign/my-campaigns', { as: creator }),
      await t.request('GET', '/admin/campaigns', { as: moderator }),
      await t.request('GET', `/admin/campaigns/${campaign._id}`, {
        as: moderator,
      }),
      await act(campaign, 'flag'),
      await act(campaign, 'reinstate'),
      await act(campaign, 'close'),
    ];
    for (const { status, text } of answers) {
      assert.equal(status, 200, text);
      assert.ok(text.includes(campaign.title), text);
      assert.doesNotMatch(text, /originalLocation/);
    }
  });
});
