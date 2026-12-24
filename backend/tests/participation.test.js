const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const Participation = require('../models/participationModel');

let creator, people;

before(async () => {
  await t.start();
  creator = await t.makeUser('user', { name: 'Creator' });
  people = await Promise.all(Array.from({ length: 10 }, () => t.makeUser()));
});
after(t.stop);

const drive = (participantGoal, fields = {}) =>
  t.makeCampaign(creator, {
    type: 'participation',
    participantGoal,
    ...fields,
  });
const join = (campaign, as) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as });
const leave = (campaign, as) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as });

/** The number shown, and the people really on the list. */
const counts = async ({ _id }) => [
  (await t.Campaign.findById(_id)).participantCount,
  await Participation.countDocuments({ campaign: _id }),
];
const tally = (results) =>
  results.reduce((sum, { status }) => {
    sum[status] = (sum[status] ?? 0) + 1;
    return sum;
  }, {});

describe('joining', () => {
  test('ten people and one place: exactly one gets it', async () => {
    const campaign = await drive(1);
    const results = await Promise.all(people.map((p) => join(campaign, p)));
    assert.deepEqual(tally(results), { 201: 1, 400: 9 });
    assert.deepEqual(await counts(campaign), [1, 1]);
    const refused = results.find((r) => r.status === 400);
    assert.match(refused.json.message, /limit reached/);
  });

  test('ten people and ten places: everyone gets one', async () => {
    const campaign = await drive(10);
    const results = await Promise.all(people.map((p) => join(campaign, p)));
    assert.deepEqual(tally(results), { 201: 10 });
    assert.deepEqual(await counts(campaign), [10, 10]);
  });

  test('the same person clicking several times joins once', async () => {
    const campaign = await drive(5);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => join(campaign, people[0])),
    );
    assert.deepEqual(tally(results), { 201: 1, 409: 3 });
    assert.deepEqual(await counts(campaign), [1, 1]);
  });

  test('is refused where it makes no sense', async () => {
    const [person] = people;
    assert.equal((await join(await drive(5))).status, 401);
    assert.equal((await join(await drive(5), creator)).status, 400);
    assert.equal((await join({ slug: 'nothing-here' }, person)).status, 404);
    const deleted = await drive(5, { isDeleted: true });
    assert.equal((await join(deleted, person)).status, 404);
    const money = await t.makeCampaign(creator);
    assert.equal((await join(money, person)).status, 400);
    for (const [status, answer] of [
      ['pending', 404],
      ['flagged', 404],
      ['rejected', 404],
      ['closed', 400],
    ]) {
      const campaign = await drive(5, { status });
      assert.equal((await join(campaign, person)).status, answer, status);
      assert.deepEqual(await counts(campaign), [0, 0]);
    }
  });
});

describe('leaving', () => {
  test('several clicks lower the count once', async () => {
    const campaign = await drive(5);
    await join(campaign, people[0]);
    await join(campaign, people[1]);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => leave(campaign, people[0])),
    );
    assert.deepEqual(tally(results), { 200: 1, 409: 3 });
    assert.deepEqual(await counts(campaign), [1, 1]);
  });

  test('is still possible when the campaign was hidden', async () => {
    const campaign = await drive(5);
    const [person] = people;
    await join(campaign, person);
    await t.Campaign.updateOne({ _id: campaign._id }, { status: 'flagged' });
    const path = `/campaign/${campaign.slug}/participation`;
    const res = await t.request('GET', path, { as: person });
    assert.equal(res.data?.joined, true, res.text);
    assert.equal((await leave(campaign, person)).status, 200);
    assert.deepEqual(await counts(campaign), [0, 0]);
    // From now on it is hidden from them, too
    assert.equal((await leave(campaign, person)).status, 404);
    assert.equal((await t.request('GET', path, { as: person })).status, 404);
  });

  test('frees the place for someone else', async () => {
    const campaign = await drive(1);
    await join(campaign, people[0]);
    assert.equal((await join(campaign, people[1])).status, 400);
    await leave(campaign, people[0]);
    assert.equal((await join(campaign, people[1])).status, 201);
    assert.deepEqual(await counts(campaign), [1, 1]);
  });

  test('joining and leaving at the same moment keeps the count right', async () => {
    const campaign = await drive(20);
    const [stay, go] = [people.slice(0, 5), people.slice(5)];
    await Promise.all(go.map((p) => join(campaign, p)));
    await Promise.all([
      ...stay.map((p) => join(campaign, p)),
      ...go.map((p) => leave(campaign, p)),
    ]);
    assert.deepEqual(await counts(campaign), [5, 5]);
  });

  test('is possible after the campaign closed', async () => {
    const campaign = await drive(5);
    await join(campaign, people[0]);
    await t.Campaign.updateOne({ _id: campaign._id }, { status: 'closed' });
    assert.equal((await leave(campaign, people[0])).status, 200);
    assert.deepEqual(await counts(campaign), [0, 0]);
  });
});

test('a deleted campaign can still be left, but not joined', async () => {
  const campaign = await drive(5);
  const [person, other] = people;
  await join(campaign, person);
  await t.Campaign.updateOne({ _id: campaign._id }, { isDeleted: true });
  assert.equal((await join(campaign, other)).status, 404);
  assert.equal((await join(campaign, person)).status, 404);
  assert.equal((await leave(campaign, other)).status, 404);
  assert.deepEqual(await counts(campaign), [1, 1]);

  const res = await leave(campaign, person);
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(await counts(campaign), [0, 0]);
  assert.equal((await leave(campaign, person)).status, 404);
});

test('the creator sees who joined last first', async () => {
  const campaign = await drive(5);
  const ages = [2, 5, 1]; // in days, not in the order they are stored
  for (const [i, days] of ages.entries()) {
    await join(campaign, people[i]);
    const { modifiedCount } = await Participation.collection.updateOne(
      {
        campaign: campaign._id,
        participant: new t.mongoose.Types.ObjectId(people[i].id),
      },
      { $set: { createdAt: new Date(Date.now() - days * 864e5) } },
    );
    assert.equal(modifiedCount, 1);
  }
  const path = `/campaign/${campaign.slug}/participants`;
  const { json } = await t.request('GET', path, { as: creator });
  assert.equal(json.results, 3); // called "results" in every list
  const { participants } = json.data;
  assert.deepEqual(
    participants.map(({ participant }) => participant._id),
    [people[2].id, people[0].id, people[1].id],
  );
});

test('my participations say whether the campaign can still be opened', async () => {
  const person = await t.makeUser();
  const campaigns = [await drive(5), await drive(5), await drive(5)];
  for (const campaign of campaigns) await join(campaign, person);
  const [, deleted, erased] = campaigns;
  await t.Campaign.updateOne({ _id: deleted._id }, { isDeleted: true });
  await t.Campaign.deleteOne({ _id: erased._id });
  const res = await t.request('GET', '/campaign/my-participations', {
    as: person,
  });
  assert.deepEqual(
    res.data.participations.map(({ campaign }) => campaign?.isPublic),
    [undefined, false, true],
  );
});
