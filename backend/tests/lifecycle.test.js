const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const Participation = require('../models/participationModel');

const REASON = 'The description does not match the photos.';
let creator, stranger, moderator, admin;

before(async () => {
  await t.start();
  [creator, stranger, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Creator' }),
    t.makeUser(),
    t.makeUser('moderator', { name: 'Mod' }),
    t.makeUser('admin'),
  ]);
});
after(t.stop);

const act = (campaign, action, as = moderator, body = { reason: REASON }) =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as,
    body,
  });
const remove = (campaign, as) =>
  t.request('DELETE', `/admin/campaigns/${campaign._id}`, { as });
const reload = (campaign) =>
  t.Campaign.findById(campaign._id).select('+moderationHistory');

describe('allowed and refused changes', () => {
  const STATES = ['pending', 'active', 'flagged', 'rejected', 'closed'];
  const ALLOWED = {
    approve: { pending: 'active' },
    reject: { pending: 'rejected', flagged: 'rejected' },
    flag: { active: 'flagged' },
    reinstate: { flagged: 'active' },
    close: { active: 'closed' },
  };

  for (const [action, moves] of Object.entries(ALLOWED)) {
    for (const from of STATES) {
      const to = moves[from];
      test(`${action} from ${from} → ${to ?? 'refused'}`, async () => {
        const campaign = await t.makeCampaign(creator, { status: from });
        const res = await act(campaign, action);
        const saved = await reload(campaign);
        if (to) {
          assert.equal(res.status, 200);
          assert.equal(res.data.campaign.status, to);
          assert.equal(saved.status, to);
          assert.equal(saved.moderationHistory.length, 1);
          const [entry] = saved.moderationHistory;
          assert.equal(entry.action, action);
          assert.equal(entry.from, from);
          assert.equal(entry.to, to);
          assert.equal(entry.by.toString(), moderator.id);
          assert.ok(entry.at instanceof Date);
        } else {
          assert.equal(res.status, 409);
          assert.equal(saved.status, from);
          assert.equal(saved.moderationHistory.length, 0);
        }
      });
    }

    test(`${action} is refused on a deleted campaign`, async () => {
      const [status] = Object.keys(moves);
      const campaign = await t.makeCampaign(creator, {
        status,
        isDeleted: true,
      });
      assert.equal((await act(campaign, action)).status, 409);
      assert.equal((await reload(campaign)).status, status);
    });
  }

  test('error messages are readable', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'closed' });
    const { json } = await act(campaign, 'flag');
    assert.equal(json.message, 'Only active campaigns can be flagged.');
    const reject = await act(campaign, 'reject');
    assert.equal(
      reject.json.message,
      'Only pending or flagged campaigns can be rejected.',
    );
  });

  test('older fundraising campaigns without payout details still work', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $unset: { payoutDetails: 1, moderationHistory: 1 } },
    );
    for (const action of [
      'approve',
      'flag',
      'reinstate',
      'close',
      'soft-delete',
      'restore',
    ]) {
      const res = await act(campaign, action);
      assert.equal(res.status, 200, `${action}: ${res.text}`);
    }
  });

  test('an unknown campaign is a 404', async () => {
    const missing = { _id: new t.mongoose.Types.ObjectId() };
    for (const action of ['approve', 'flag', 'soft-delete', 'restore']) {
      assert.equal((await act(missing, action)).status, 404, action);
    }
  });
});

describe('a creator without an active account', () => {
  for (const [action, from] of [
    ['approve', 'pending'],
    ['reinstate', 'flagged'],
  ]) {
    test(`${action} is refused until the account is recovered`, async () => {
      const gone = await t.makeUser('user', { isDeleted: true });
      const campaign = await t.makeCampaign(gone, { status: from });

      const refused = await act(campaign, action);
      assert.equal(refused.status, 409);
      assert.match(refused.json.message, /account/);
      const saved = await reload(campaign);
      assert.equal(saved.status, from);
      assert.equal(saved.moderationHistory.length, 0);

      const recovered = await t.request(
        'PATCH',
        `/admin/users/${gone.id}/recover`,
        { as: admin },
      );
      assert.equal(recovered.status, 200, recovered.text);
      assert.equal((await act(campaign, action)).status, 200);
    });
  }

  test('their campaign can still be rejected, deleted and restored', async () => {
    const gone = await t.makeUser('user', { isDeleted: true });
    const campaign = await t.makeCampaign(gone, { status: 'flagged' });
    for (const action of ['reject', 'soft-delete', 'restore']) {
      assert.equal((await act(campaign, action)).status, 200, action);
    }
    assert.equal((await act(campaign, 'approve')).status, 409);
  });
});

describe('reasons', () => {
  test('reject and flag need 10 to 500 characters', async () => {
    const pending = await t.makeCampaign(creator, { status: 'pending' });
    const active = await t.makeCampaign(creator);
    const bad = [
      undefined,
      {},
      { reason: '' },
      { reason: 'too short' },
      { reason: ' '.repeat(50) },
      { reason: 'x'.repeat(501) },
      { reason: 1234567890123 },
      { reason: ['a long enough reason'] },
    ];
    for (const body of bad) {
      for (const [campaign, action] of [
        [pending, 'reject'],
        [active, 'flag'],
      ]) {
        const res = await t.request(
          'PATCH',
          `/admin/campaigns/${campaign._id}/${action}`,
          { as: moderator, body },
        );
        assert.equal(res.status, 400, `${action} ${JSON.stringify(body)}`);
      }
    }
    assert.equal((await reload(pending)).status, 'pending');
    assert.equal((await reload(active)).status, 'active');
    assert.equal(
      (await act(active, 'flag', moderator, { reason: 'x'.repeat(500) }))
        .status,
      200,
    );
  });

  test('approve works without a request body', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    const res = await t.request(
      'PATCH',
      `/admin/campaigns/${campaign._id}/approve`,
      {
        as: moderator,
      },
    );
    assert.equal(res.status, 200);
  });

  test('the creator sees the latest reason, and only while it applies', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'active' });
    const mine = async () => {
      const res = await t.request('GET', '/campaign/my-campaigns', {
        as: creator,
      });
      assert.doesNotMatch(res.text, /moderationHistory/);
      return res.data.campaigns.find((c) => c._id === campaign._id.toString());
    };
    assert.equal((await mine()).moderationReason, null);
    await act(campaign, 'flag', moderator, {
      reason: 'First reason given here',
    });
    assert.equal((await mine()).moderationReason, 'First reason given here');
    await act(campaign, 'reject', moderator, {
      reason: 'Second reason given here',
    });
    assert.equal((await mine()).moderationReason, 'Second reason given here');
    await t.request('PATCH', `/campaign/${campaign.slug}`, {
      as: creator,
      body: { description: 'An improved description. '.repeat(4) },
    });
    assert.equal((await mine()).moderationReason, null);
    await act(campaign, 'approve');
    assert.equal((await mine()).moderationReason, null);
  });

  test('nobody else sees reasons or history', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'active' });
    await act(campaign, 'flag');
    await act(campaign, 'reinstate');
    for (const path of ['/campaign?limit=100', `/campaign/${campaign.slug}`]) {
      const res = await t.request('GET', path, { as: stranger });
      assert.equal(res.status, 200);
      assert.doesNotMatch(res.text, /moderation|does not match the photos/);
    }
  });

  test('moderators see the full history with names', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await act(campaign, 'approve');
    await act(campaign, 'flag');
    const res = await t.request('GET', `/admin/campaigns/${campaign._id}`, {
      as: moderator,
    });
    const history = res.data.campaign.moderationHistory;
    assert.deepEqual(
      history.map((h) => h.action),
      ['approve', 'flag'],
    );
    assert.equal(history[1].by.name, 'Mod');
    assert.equal(history[1].reason, REASON);
    assert.doesNotMatch(res.text, /payoutDetails|creator@testbank/);
  });
});

describe('two people at once', () => {
  test('two approvals: one succeeds, one conflicts', async () => {
    for (let i = 0; i < 10; i++) {
      const campaign = await t.makeCampaign(creator, { status: 'pending' });
      const results = await Promise.all([
        act(campaign, 'approve', moderator),
        act(campaign, 'approve', admin),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal((await reload(campaign)).moderationHistory.length, 1);
    }
  });

  test('approve against reject: exactly one wins', async () => {
    for (let i = 0; i < 10; i++) {
      const campaign = await t.makeCampaign(creator, { status: 'pending' });
      const results = await Promise.all([
        act(campaign, 'approve', moderator),
        act(campaign, 'reject', admin),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const saved = await reload(campaign);
      assert.equal(saved.moderationHistory.length, 1);
      assert.equal(saved.status, saved.moderationHistory[0].to);
    }
  });

  test('approving a version that has since been edited is refused', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    const reviewed = campaign.updatedAt.toISOString();
    const edit = await t.request('PATCH', `/campaign/${campaign.slug}`, {
      as: creator,
      body: { title: 'Something quite different' },
    });
    assert.equal(edit.status, 200);
    const stale = await act(campaign, 'approve', moderator, {
      reviewedAt: reviewed,
    });
    assert.equal(stale.status, 409);
    assert.equal((await reload(campaign)).status, 'pending');
    const fresh = (await reload(campaign)).updatedAt.toISOString();
    assert.equal(
      (await act(campaign, 'approve', moderator, { reviewedAt: fresh })).status,
      200,
    );
  });

  test('an invalid review time is refused', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    for (const reviewedAt of ['nonsense', {}, 5, null]) {
      const res = await act(campaign, 'approve', moderator, { reviewedAt });
      assert.equal(res.status, 400, JSON.stringify(reviewedAt));
    }
  });

  test('an edit racing an approval never goes live unreviewed', async () => {
    for (let i = 0; i < 15; i++) {
      const campaign = await t.makeCampaign(creator, { status: 'pending' });
      const [edit] = await Promise.all([
        t.request('PATCH', `/campaign/${campaign.slug}`, {
          as: creator,
          body: { title: 'Swapped at the last second' },
        }),
        act(campaign, 'approve', moderator, {
          reviewedAt: campaign.updatedAt.toISOString(),
        }),
      ]);
      const saved = await reload(campaign);
      assert.ok([200, 409].includes(edit.status), edit.text);
      if (saved.title === 'Swapped at the last second') {
        assert.equal(saved.status, 'pending');
      }
    }
  });
});

describe('deleting and restoring', () => {
  test('soft delete, then restore to pending', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'closed' });
    assert.equal((await act(campaign, 'restore')).status, 409);
    const deleted = await act(campaign, 'soft-delete');
    assert.equal(deleted.status, 200);
    assert.equal(deleted.data.campaign.isDeleted, true);
    assert.equal((await act(campaign, 'soft-delete')).status, 409);
    const restored = await act(campaign, 'restore');
    assert.equal(restored.status, 200);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'pending');
    assert.equal(saved.isDeleted, false);
    assert.equal(saved.deletedAt, null);
    assert.equal(saved.deletedBy, null);
    assert.deepEqual(
      saved.moderationHistory.map((h) => [h.action, h.from, h.to]),
      [
        ['delete', 'closed', 'deleted'],
        ['restore', 'deleted', 'pending'],
      ],
    );
  });

  test('a creator deleting their own campaign is recorded', async () => {
    const campaign = await t.makeCampaign(creator);
    const path = `/campaign/${campaign.slug}`;
    assert.equal(
      (await t.request('DELETE', path, { as: stranger })).status,
      403,
    );
    assert.equal(
      (await t.request('DELETE', path, { as: creator })).status,
      204,
    );
    assert.equal(
      (await t.request('DELETE', path, { as: creator })).status,
      404,
    );
    const saved = await reload(campaign);
    assert.equal(saved.isDeleted, true);
    assert.equal(saved.deletedBy.toString(), creator.id);
    assert.equal(saved.moderationHistory[0].by.toString(), creator.id);
  });

  test('only admins can delete permanently, and only after a soft delete', async () => {
    const live = await t.makeCampaign(creator);
    const deleted = await t.makeCampaign(creator, { isDeleted: true });
    assert.equal((await remove(live, admin)).status, 409);
    assert.equal((await remove(deleted, moderator)).status, 403);
    assert.ok(await reload(deleted));
    assert.equal((await remove(deleted, admin)).status, 204);
    assert.equal(await reload(deleted), null);
    assert.equal((await remove(deleted, admin)).status, 404);
  });

  test('deleting one permanently also removes who joined it', async () => {
    const person = await t.makeUser();
    const [erased, kept] = [
      await t.makeCampaign(creator, { type: 'participation' }),
      await t.makeCampaign(creator, { type: 'participation' }),
    ];
    for (const { slug } of [erased, kept]) {
      const path = `/campaign/${slug}/join`;
      assert.equal((await t.request('POST', path, { as: person })).status, 201);
    }
    const joined = async () =>
      (await Participation.find({ participant: person.id })).map(
        ({ campaign }) => campaign.toString(),
      );
    await act(erased, 'soft-delete');
    assert.equal((await joined()).length, 2); // it can be restored
    assert.equal((await remove(erased, admin)).status, 204);
    assert.deepEqual(await joined(), [kept._id.toString()]);
  });

  test('a campaign that received money can never be deleted permanently', async () => {
    for (const status of ['captured', 'refunded']) {
      const campaign = await t.makeCampaign(creator, { isDeleted: true });
      await t.Donation.create({
        donor: stranger.id,
        campaign: campaign._id,
        amount: 5,
        status,
        razorpayOrderId: `o-${status}`,
        razorpayPaymentId: `p-${status}`,
      });
      assert.equal((await remove(campaign, admin)).status, 409);
      assert.ok(await reload(campaign));
    }
  });
});

describe('erasing a campaign someone is paying for', () => {
  const HOUR = 3600 * 1000;
  const orderFor = async (campaign, status, hoursAgo) => {
    const order = { id: `order_${campaign._id}`, amount: 500, currency: 'INR' };
    await t.Donation.collection.insertOne({
      donor: new t.mongoose.Types.ObjectId(stranger.id),
      campaign: campaign._id,
      amount: 5,
      currency: 'INR',
      status,
      razorpayOrderId: order.id,
      createdAt: new Date(Date.now() - hoursAgo * HOUR),
    });
    return order;
  };

  for (const status of ['created', 'failed']) {
    test(`waits while a ${status} payment can still arrive`, async () => {
      const recent = await t.makeCampaign(creator, { isDeleted: true });
      await orderFor(recent, status, 47);
      const res = await remove(recent, admin);
      assert.equal(res.status, 409, res.text);
      assert.match(res.json.message, /still be paying/);
      assert.ok(await reload(recent));

      const old = await t.makeCampaign(creator, { isDeleted: true });
      await orderFor(old, status, 49);
      assert.equal((await remove(old, admin)).status, 204);
    });
  }

  test('a payment at the last moment stops it', async (context) => {
    const campaign = await t.makeCampaign(creator, { isDeleted: true });
    const order = await orderFor(campaign, 'created', 49);
    // It arrives after the check for payments, just before the deletion
    const { deleteOne } = t.Campaign;
    let paid;
    context.mock.method(t.Campaign, 'deleteOne', function (...args) {
      const erase = () => deleteOne.apply(this, args);
      if (paid) return erase();
      return t.verifyPayment(stranger, order).then((res) => {
        paid = res;
        return erase();
      });
    });
    const res = await remove(campaign, admin);
    assert.equal(paid.status, 200, paid.text);
    assert.equal(res.status, 409, res.text);
    assert.equal((await reload(campaign)).amountRaised, 5);
  });
});

describe('your own campaign', () => {
  for (const [role, action, status] of [
    ['moderator', 'approve', 'pending'],
    ['admin', 'approve', 'pending'],
    ['moderator', 'reinstate', 'flagged'],
    ['admin', 'reinstate', 'flagged'],
  ]) {
    test(`${role}: cannot ${action} it, but someone else can`, async () => {
      const own = role === 'admin' ? admin : moderator;
      const other = role === 'admin' ? moderator : admin;
      const campaign = await t.makeCampaign(own, { status });
      const res = await act(campaign, action, own);
      assert.equal(res.status, 403, res.text);
      assert.match(res.json.message, /your own campaign/i);
      const saved = await reload(campaign);
      assert.equal(saved.status, status);
      assert.equal(saved.moderationHistory.length, 0);
      assert.equal((await act(campaign, action, other)).status, 200);
    });
  }

  test('it can still be flagged, closed, deleted and restored', async () => {
    for (const action of ['flag', 'close', 'soft-delete']) {
      const campaign = await t.makeCampaign(moderator);
      const res = await act(campaign, action, moderator);
      assert.equal(res.status, 200, res.text);
      if (action !== 'soft-delete') continue;
      const back = await act(campaign, 'restore', moderator);
      assert.equal(back.data.campaign.status, 'pending');
    }
  });
});

describe('who may moderate', () => {
  test('logged-out visitors and regular users are refused everywhere', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    const id = campaign._id;
    const endpoints = [
      '',
      '/counts',
      '/pending',
      '/active',
      '/flagged',
      '/rejected',
      '/closed',
      '/deleted',
      `/${id}`,
    ].map((p) => ['GET', p]);
    for (const action of [
      'approve',
      'reject',
      'flag',
      'reinstate',
      'close',
      'soft-delete',
      'restore',
    ]) {
      endpoints.push(['PATCH', `/${id}/${action}`]);
    }
    endpoints.push(['DELETE', `/${id}`]);
    for (const [method, path] of endpoints) {
      const url = `/admin/campaigns${path}`;
      assert.equal(
        (await t.request(method, url)).status,
        401,
        `${method} ${url}`,
      );
      for (const as of [stranger, creator]) {
        assert.equal(
          (await t.request(method, url, { as })).status,
          403,
          `${method} ${url}`,
        );
      }
    }
    assert.equal((await reload(campaign)).status, 'pending');
  });
});

describe('lists and counts', () => {
  test('totals and paging are right, and deleted campaigns stay out', async () => {
    await t.Campaign.deleteMany({});
    const add = (n, fields) =>
      Promise.all(
        Array.from({ length: n }, (_, i) =>
          t.makeCampaign(creator, {
            title: `List ${fields.status} ${fields.isDeleted ?? ''} number ${i}`,
            ...fields,
          }),
        ),
      );
    await add(30, { status: 'pending' });
    await add(2, { status: 'flagged' });
    await add(3, { status: 'rejected' });
    await add(1, { status: 'closed' });
    await add(4, { status: 'active' });
    for (const status of [
      'pending',
      'flagged',
      'active',
      'rejected',
      'closed',
    ]) {
      await add(1, { status, isDeleted: true });
    }

    const get = async (path) =>
      (await t.request('GET', `/admin/campaigns${path}`, { as: moderator }))
        .json;
    assert.deepEqual((await get('/counts')).data.counts, {
      pending: 30,
      active: 4,
      flagged: 2,
      rejected: 3,
      closed: 1,
      deleted: 5,
      all: 45,
    });

    const first = await get('/pending?page=1&limit=25');
    const second = await get('/pending?page=2&limit=25');
    const third = await get('/pending?page=3&limit=25');
    assert.deepEqual(
      [first.results, first.total, first.totalPages],
      [25, 30, 2],
    );
    assert.deepEqual([second.results, second.page], [5, 2]);
    assert.deepEqual([third.results, third.total], [0, 30]);
    const ids = [...first.data.campaigns, ...second.data.campaigns].map(
      (c) => c._id,
    );
    assert.equal(new Set(ids).size, 30);

    for (const [path, total] of [
      ['/active', 4],
      ['/flagged', 2],
      ['/rejected', 3],
      ['/closed', 1],
      ['/deleted', 5],
      ['', 45],
    ]) {
      const list = await get(path);
      assert.equal(list.total, total, path);
      if (path && path !== '/deleted') {
        assert.ok(
          list.data.campaigns.every((c) => !c.isDeleted),
          path,
        );
      }
    }
  });

  test('counts are zero when there is nothing', async () => {
    await t.Campaign.deleteMany({});
    const { data } = await t.request('GET', '/admin/campaigns/counts', {
      as: admin,
    });
    assert.deepEqual(new Set(Object.values(data.counts)), new Set([0]));
  });
});
