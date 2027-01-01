const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');

let admin;

const act = (as, user, action, body) =>
  t.request('PATCH', `/admin/users/${user.id}/${action}`, { as, body });
const setRole = (as, user, role) => act(as, user, 'role', { role });
const purge = (as, user) =>
  t.request('DELETE', `/admin/users/${user.id}`, { as });
const saved = (user) => t.User.findById(user.id);
const list = async (query = '') => {
  const res = await t.request('GET', `/admin/users${query}`, { as: admin });
  assert.equal(res.status, 200, res.text);
  return res.json;
};
const activeAdmins = () =>
  t.User.countDocuments({ role: 'admin', isDeleted: false });

before(() => t.start());
beforeEach(async () => {
  await t.User.deleteMany({});
  admin = await t.makeUser('admin');
});
after(t.stop);

describe('permissions', () => {
  test('every user endpoint is for admins only', async () => {
    const target = await t.makeUser('user');
    const [moderator, user] = await Promise.all([
      t.makeUser('moderator'),
      t.makeUser('user'),
    ]);
    for (const [method, path, body] of [
      ['GET', ''],
      ['GET', '/deleted'],
      ['GET', `/${target.id}`],
      ['PATCH', `/${target.id}/role`, { role: 'admin' }],
      ['PATCH', `/${target.id}/deactivate`],
      ['PATCH', `/${target.id}/recover`],
      ['DELETE', `/${target.id}`],
    ]) {
      const send = (as) =>
        t.request(method, `/admin/users${path}`, { as, body });
      assert.equal((await send(undefined)).status, 401, `${method} ${path}`);
      assert.equal((await send(user)).status, 403, `${method} ${path}`);
      assert.equal((await send(target)).status, 403, `${method} ${path}`);
      assert.equal((await send(moderator)).status, 403, `${method} ${path}`);
    }
    const after = await saved(target);
    assert.deepEqual([after.role, after.isDeleted], ['user', false]);
  });
});

describe('list', () => {
  test('search finds part of a name or email, in any case', async () => {
    await t.makeUser('user', { name: 'Ravi Kumar', email: 'rk@mail.test' });
    await t.makeUser('user', { name: 'Someone', email: 'kumari@mail.test' });
    const names = async (q) =>
      (await list(`?search=${encodeURIComponent(q)}`)).data.users
        .map((u) => u.name)
        .sort();
    assert.deepEqual(await names('KUMAR'), ['Ravi Kumar', 'Someone']);
    assert.deepEqual(await names(' rk@mail.test '), ['Ravi Kumar']);
    assert.deepEqual(await names('.*'), [], 'treated as plain text');
    assert.deepEqual(await names('('), []);
  });

  test('filters by role and state, together with search', async () => {
    await t.makeUser('moderator', { name: 'Neha' });
    await t.makeUser('user', { name: 'Neha', isDeleted: true });
    assert.equal((await list('?role=moderator')).total, 1);
    assert.equal((await list('?state=active')).total, 2);
    assert.equal((await list('?state=deactivated')).total, 1);
    assert.equal((await list('?search=neha')).total, 2);
    assert.equal((await list('?search=neha&state=active')).total, 1);
    assert.equal((await list('?search=neha&role=admin')).total, 0);
    // Anything unexpected is ignored
    assert.equal((await list('?state=x&search[a]=1')).total, 3);
  });

  test('has no private fields', async () => {
    await t.makeUser('user', {
      passwordResetToken: 'secret',
      passwordResetTokenExpiry: new Date(),
      passwordResetEmails: [new Date()],
      passwordChangedAt: new Date(0),
    });
    const { data } = await list();
    for (const user of data.users) {
      assert.doesNotMatch(
        JSON.stringify(user),
        /password|adminLock|campaignLock/i,
      );
      const one = await t.request('GET', `/admin/users/${user._id}`, {
        as: admin,
      });
      assert.equal(one.status, 200);
      assert.doesNotMatch(one.text, /password|adminLock|campaignLock/i);
    }
  });
});

describe('details', () => {
  test('count what the user has done', async () => {
    const user = await t.makeUser('user');
    await t.makeCampaign(user);
    const res = await t.request('GET', `/admin/users/${user.id}`, {
      as: admin,
    });
    assert.equal(res.data.user.email, user.email);
    assert.deepEqual(res.data.activity, {
      campaigns: 1,
      donations: 0,
      pledges: 0,
      participations: 0,
    });
  });

  test('unknown and invalid ids', async () => {
    const id = new t.mongoose.Types.ObjectId();
    const get = (path) =>
      t.request('GET', `/admin/users/${path}`, { as: admin });
    assert.equal((await get(id)).status, 404);
    assert.equal((await get('nonsense')).status, 400);
    for (const action of ['role', 'deactivate', 'recover']) {
      const res = await act(admin, { id }, action, { role: 'user' });
      assert.equal(res.status, 404, action);
    }
    assert.equal((await purge(admin, { id })).status, 404);
  });
});

describe('role', () => {
  test('can be changed to a known role only', async () => {
    const user = await t.makeUser('user');
    const res = await setRole(admin, user, 'moderator');
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.user.role, 'moderator');
    assert.doesNotMatch(res.text, /password|adminLock|campaignLock/i);

    for (const role of [undefined, '', 'owner', 'constructor', ['admin'], {}]) {
      const bad = await setRole(admin, user, role);
      assert.equal(bad.status, 400, `${role}: ${bad.text}`);
    }
    const noBody = await act(admin, user, 'role');
    assert.equal(noBody.status, 400, noBody.text);
    assert.equal((await setRole(admin, user, 'moderator')).status, 409);
    assert.equal((await saved(user)).role, 'moderator');
  });

  test('applies to the next request, and never to yourself', async () => {
    const user = await t.makeUser('user');
    await setRole(admin, user, 'admin');
    const res = await t.request('GET', '/admin/users', { as: user });
    assert.equal(res.status, 200);
    assert.equal((await setRole(admin, admin, 'user')).status, 400);
    assert.equal((await saved(admin)).role, 'admin');
  });

  test('of a deactivated user cannot be changed', async () => {
    const user = await t.makeUser('user', { isDeleted: true });
    assert.equal((await setRole(admin, user, 'admin')).status, 409);
  });
});

describe('deactivate and recover', () => {
  test('locks the user out until they are recovered', async () => {
    const user = await t.signUp('Omar');
    const res = await act(admin, user, 'deactivate');
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.user.isDeleted, true);
    assert.equal((await saved(user)).deletedBy.toString(), admin.id);
    const me = await t.request('GET', '/users/me', { as: user });
    assert.equal(me.status, 401);
    assert.equal((await t.login(user.email)).status, 401);

    const back = await act(admin, user, 'recover');
    assert.equal(back.status, 200, back.text);
    assert.doesNotMatch(back.text, /password|adminLock|campaignLock/i);
    assert.equal((await t.login(user.email)).status, 200);
  });

  test('flags the live campaigns, which stay flagged after recovery', async () => {
    const user = await t.makeUser('user');
    const make = (status, title) => t.makeCampaign(user, { status, title });
    const live = await make('active', 'The live campaign');
    const closed = await make('closed', 'The closed campaign');
    const other = await t.makeCampaign(admin, { title: 'Somebody elses one' });
    await act(admin, user, 'deactivate');

    const status = async (c) => (await t.Campaign.findById(c._id)).status;
    assert.equal(await status(live), 'flagged');
    assert.equal(await status(closed), 'closed');
    assert.equal(await status(other), 'active');

    const entry = (
      await t.Campaign.findById(live._id).select('+moderationHistory')
    ).moderationHistory.at(-1);
    assert.deepEqual(
      [entry.action, entry.from, entry.to, entry.by.toString()],
      ['flag', 'active', 'flagged', admin.id],
    );

    await act(admin, user, 'recover');
    assert.equal(await status(live), 'flagged');
    const review = await t.request('GET', `/admin/campaigns/${live._id}`, {
      as: admin,
    });
    assert.equal(review.data.campaign.creator.isDeleted, false);
  });

  test('no campaign goes live while its creator is being deactivated', async () => {
    const moderator = await t.makeUser('moderator');
    for (let i = 0; i < 15; i += 1) {
      const user = await t.makeUser('user');
      const campaign = await t.makeCampaign(user, { status: 'pending' });
      const [approved, deactivated] = await Promise.all([
        t.request('PATCH', `/admin/campaigns/${campaign._id}/approve`, {
          as: moderator,
        }),
        act(admin, user, 'deactivate'),
      ]);
      assert.equal(deactivated.status, 200, deactivated.text);

      // Approved first and then hidden, or not approved at all
      const { status } = await t.Campaign.findById(campaign._id);
      assert.equal(status, approved.status === 200 ? 'flagged' : 'pending');
      if (approved.status !== 200) assert.equal(approved.status, 409);
    }
  });

  describe('what the user promised', () => {
    const goodsPledge = (user, campaign, fields) =>
      GoodsDonation.create({
        donor: user.id,
        campaign: campaign._id,
        address: 'Nagpur',
        items: [{ item: 'Rice', quantity: 10 }],
        preferredCollectionDate: new Date(Date.now() + 86400000),
        ...fields,
      });
    const pledgeRequest = (campaign, as) =>
      t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
        as,
        body: {
          address: 'Nagpur',
          items: [{ item: 'Rice', quantity: 10 }],
          preferredCollectionDate: new Date(Date.now() + 86400000),
        },
      });
    const join = (campaign, as) =>
      t.request('POST', `/campaign/${campaign.slug}/join`, { as });

    for (const [name, leaves] of [
      ['is deactivated', (user) => act(admin, user, 'deactivate')],
      ['deletes their account', (user) => t.deleteMe(user)],
    ]) {
      test(`is free again when someone ${name}`, async () => {
        const [owner, user, other] = await Promise.all(
          [1, 2, 3].map(() => t.makeUser('user')),
        );
        const [goods, full, closed] = [
          await t.makeCampaign(owner, { type: 'goods-donation' }),
          await t.makeCampaign(owner, {
            type: 'participation',
            participantGoal: 1,
          }),
          await t.makeCampaign(owner, { type: 'participation' }),
        ];
        const open = await goodsPledge(user, goods);
        const collected = await goodsPledge(user, goods, {
          status: 'collected',
        });
        assert.equal((await join(full, user)).status, 201);
        assert.equal((await join(closed, user)).status, 201);
        await t.Campaign.updateOne({ _id: closed._id }, { status: 'closed' });
        assert.equal((await pledgeRequest(goods, other)).status, 400);
        assert.equal((await join(full, other)).status, 400);

        assert.ok((await leaves(user)).status < 300);
        const status = async ({ _id }) =>
          (await GoodsDonation.findById(_id)).status;
        assert.equal(await status(open), 'cancelled');
        assert.equal(await status(collected), 'collected');
        assert.equal((await pledgeRequest(goods, other)).status, 201);
        assert.equal((await join(full, other)).status, 201);

        // Who took part in a finished campaign stays on record
        const places = async ({ _id }) => [
          (await t.Campaign.findById(_id)).participantCount,
          await Participation.countDocuments({ campaign: _id }),
        ];
        assert.deepEqual(await places(full), [1, 1]);
        assert.deepEqual(await places(closed), [1, 1]);
      });
    }

    describe('nothing is left behind when the account is closed', () => {
      const promises = {
        pledging: {
          Model: GoodsDonation,
          type: 'goods-donation',
          send: pledgeRequest,
          left: (user) => ({ donor: user.id, status: 'pledged' }),
        },
        joining: {
          Model: Participation,
          type: 'participation',
          send: join,
          left: (user) => ({ participant: user.id }),
        },
      };
      for (const [name, { Model, type, send, left }] of Object.entries(
        promises,
      )) {
        const prepare = async () => {
          const [owner, user] = [
            await t.makeUser('user'),
            await t.makeUser('user'),
          ];
          return [user, await t.makeCampaign(owner, { type })];
        };
        const check = async (user, campaign) => {
          assert.equal(await Model.countDocuments(left(user)), 0);
          const saved = await t.Campaign.findById(campaign._id);
          assert.equal(saved.participantCount, 0);
        };

        test(`just before ${name}`, async (ctx) => {
          const [user, campaign] = await prepare();
          const { connection } = t.mongoose;
          const { transaction } = connection;
          // The request was already let in
          ctx.mock.method(connection, 'transaction', async function (...args) {
            ctx.mock.restoreAll();
            assert.equal((await act(admin, user, 'deactivate')).status, 200);
            return transaction.apply(this, args);
          });
          const res = await send(campaign, user);
          assert.equal(res.status, 401, res.text);
          await check(user, campaign);
        });

        test(`while ${name}`, async (ctx) => {
          const [user, campaign] = await prepare();
          const { create } = Model;
          let closing;
          ctx.mock.method(Model, 'create', async function (...args) {
            ctx.mock.restoreAll();
            const created = await create.apply(this, args);
            closing = act(admin, user, 'deactivate');
            // Time enough to finish, if it doesn't have to wait for this
            await new Promise((resolve) => setTimeout(resolve, 300));
            return created;
          });
          const res = await send(campaign, user);
          assert.equal(res.status, 201, res.text);
          assert.equal((await closing).status, 200);
          await check(user, campaign);
        });
      }
    });
  });

  test('refuses yourself, other admins and repeats', async () => {
    const [other, user] = await Promise.all([
      t.makeUser('admin'),
      t.makeUser('user'),
    ]);
    assert.equal((await act(admin, admin, 'deactivate')).status, 400);
    assert.equal((await act(admin, other, 'deactivate')).status, 409);
    assert.equal((await act(admin, user, 'recover')).status, 409);
    assert.equal((await act(admin, user, 'deactivate')).status, 200);
    assert.equal((await act(admin, user, 'deactivate')).status, 409);
    assert.equal(await activeAdmins(), 2);
  });
});

describe('at least one admin always remains', () => {
  const { deleteMe } = t;

  test('the only admin cannot remove their own access', async () => {
    const res = await deleteMe(admin);
    assert.equal(res.status, 409, res.text);
    assert.equal((await setRole(admin, admin, 'user')).status, 400);
    assert.equal((await act(admin, admin, 'deactivate')).status, 400);
    assert.equal((await purge(admin, admin)).status, 400);
    assert.equal(await activeAdmins(), 1);
  });

  test('a deactivated admin does not count as remaining', async () => {
    await t.makeUser('admin', { isDeleted: true });
    assert.equal((await deleteMe(admin)).status, 409);
  });

  test('an admin can leave when another remains', async () => {
    const other = await t.makeUser('admin');
    assert.equal((await deleteMe(admin)).status, 204);
    assert.equal((await deleteMe(other)).status, 409);
  });

  test('anyone else can delete their account, even with no admins', async () => {
    const user = await t.makeUser('user');
    await t.User.deleteOne({ _id: admin.id });
    assert.equal((await deleteMe(user)).status, 204);
  });

  // Several rounds, because a race may not show up every time
  for (const [name, first, second] of [
    [
      'demote each other',
      (a, b) => setRole(a, b, 'user'),
      (a, b) => setRole(b, a, 'user'),
    ],
    ['delete their accounts', (a) => deleteMe(a), (a, b) => deleteMe(b)],
    ['demote and delete', (a, b) => setRole(a, b, 'user'), (a) => deleteMe(a)],
  ]) {
    test(`two admins ${name} at the same moment`, async () => {
      for (let round = 0; round < 8; round++) {
        await t.User.deleteMany({});
        const [a, b] = [await t.makeUser('admin'), await t.makeUser('admin')];
        const results = await Promise.all([first(a, b), second(a, b)]);
        assert.equal(await activeAdmins(), 1, `round ${round}`);
        assert.equal(results.filter((r) => r.status < 300).length, 1);
        assert.ok(
          results.every((r) => r.status < 500),
          results.map((r) => r.text).join(),
        );
      }
    });
  }
});

describe('permanent delete', () => {
  // erase.test.js has everything that is erased
  test('empties the record of a deactivated user', async () => {
    const user = await t.makeUser('user');
    assert.equal((await purge(admin, user)).status, 409);
    await act(admin, user, 'deactivate');
    assert.equal((await purge(admin, user)).status, 204);
    const { name, email, deletedBy } = await saved(user);
    assert.equal(name, 'Deleted user');
    assert.notEqual(email, user.email);
    assert.equal(deletedBy.toString(), admin.id);
  });

  test('never removes an admin', async () => {
    const other = await t.makeUser('admin', { isDeleted: true });
    assert.equal((await purge(admin, other)).status, 409);
    assert.ok(await saved(other));
  });

  test('keeps what the user gave and started', async () => {
    const owner = await t.makeUser('user');
    const campaign = (await t.makeCampaign(owner))._id;
    const history = {
      campaign: (user) => t.makeCampaign(user, { isDeleted: true }),
      donation: (user) =>
        t.Donation.create({
          donor: user.id,
          campaign,
          amount: 5,
          razorpayOrderId: `o-${user.id}`,
          razorpayPaymentId: `p-${user.id}`,
        }),
      pledge: (user) =>
        GoodsDonation.create({
          donor: user.id,
          campaign,
          address: 'Nagpur',
          items: [{ item: 'Rice', quantity: 1 }],
          preferredCollectionDate: new Date(Date.now() + 86400000),
        }),
      participation: (user) =>
        Participation.create({ participant: user.id, campaign }),
    };
    for (const [name, create] of Object.entries(history)) {
      const user = await t.makeUser('user', { isDeleted: true });
      const { constructor: Model, _id } = await create(user);
      const res = await purge(admin, user);
      assert.equal(res.status, 204, `${name}: ${res.text}`);
      assert.equal((await saved(user)).name, 'Deleted user');
      const isKept = Boolean(await Model.exists({ _id }));
      // A place in a campaign that goes on is free again
      assert.equal(isKept, name !== 'participation', name);
    }
  });
});
