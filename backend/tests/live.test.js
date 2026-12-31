const { test, before, after, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const t = require('./helpers');
const Notification = require('../models/notificationModel');
const live = require('../services/live');

let creator, donor, helper, moderator, admin;

before(async () => {
  await t.start();
  [creator, donor, helper, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Secret Creator' }),
    t.makeUser('user', { name: 'Secret Donor' }),
    t.makeUser('user', { name: 'Secret Helper' }),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
after(() => t.stop());
afterEach(() => t.getIo().disconnectSockets(true));

const ok = (res) => {
  assert.ok(res.status < 300, `${res.status} ${res.text}`);
  return res;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Wait until something is true. */
const until = async (isTrue, what = 'it') => {
  const deadline = Date.now() + 3000;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error(`Waited too long for ${what}`);
    await sleep(5);
  }
};
/** Long enough for a message that should not come. */
const settle = () => sleep(150);

const messages = (client, event) =>
  client.received.filter(([name]) => name === event).map(([, data]) => data);
const last = (client, event) => messages(client, event).at(-1);
/** Wait until the last message of a kind is exactly this. */
const lastIs = async (client, event, expected) => {
  try {
    await until(() => {
      try {
        assert.deepEqual(last(client, event), expected);
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    assert.deepEqual(last(client, event), expected);
  }
};

const watch = (client, slug) => client.timeout(3000).emitWithAck('watch', slug);
/** Someone looking at a campaign. The first message has already arrived. */
const watcher = async (campaign, as) => {
  const client = await t.connect(as);
  assert.deepEqual(await watch(client, campaign.slug), { watching: true });
  await until(() => last(client, 'progress'), 'the first values');
  return client;
};
const rooms = () => t.getIo().sockets.adapter.rooms;

const money = (fields) => t.makeCampaign(creator, fields);
const people = (fields) =>
  t.makeCampaign(creator, { type: 'participation', ...fields });
const goods = (fields) =>
  t.makeCampaign(creator, { type: 'goods-donation', ...fields });

const order = async (campaign, amount, as = donor) =>
  ok(await t.createOrder(as, campaign, amount)).data.order;
const donate = async (campaign, amount) =>
  ok(await t.paymentEvent('captured', await order(campaign, amount)));
const join = (campaign, as) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as });
const leave = (campaign, as) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as });
const pledge = async (campaign, quantity, item = 'Rice') =>
  ok(
    await t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
      as: donor,
      body: {
        items: [{ item, quantity }],
        address: '12 Secret Street',
        preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
      },
    }),
  ).data.donation;
const finish = (action, { _id }, as) =>
  t.request('PATCH', `/goods-donations/${_id}/${action}`, { as });
const moderate = (action, campaign, reason = 'Reported by several people') =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as: moderator,
    body: { reason },
  });

describe('progress', () => {
  test('starts with the current values', async () => {
    const [a, b, c] = [
      await money({ amountRaised: 300 }),
      await people({ participantCount: 4 }),
      await goods({ items: [{ name: 'Rice', needed: 10, received: 2 }] }),
    ];
    await pledge(c, 3);
    const seen = await Promise.all([a, b, c].map((each) => watcher(each)));
    assert.deepEqual(
      seen.map((client) => messages(client, 'progress')),
      [
        [{ slug: a.slug, status: 'active', amountRaised: 300 }],
        [{ slug: b.slug, status: 'active', participantCount: 4 }],
        [
          {
            slug: c.slug,
            status: 'active',
            items: [{ name: 'Rice', needed: 10, received: 2, pledged: 3 }],
          },
        ],
      ],
    );
  });

  test('a donation, confirmed by the browser and by Razorpay', async () => {
    const campaign = await money();
    const [visitor, member] = [
      await watcher(campaign),
      await watcher(campaign, helper),
    ];
    const paid = await order(campaign, 400);
    await settle();
    assert.equal(messages(visitor, 'progress').length, 1); // not paid yet

    const start = Date.now();
    ok(await t.verifyPayment(donor, paid));
    const expected = {
      slug: campaign.slug,
      status: 'active',
      amountRaised: 400,
    };
    await lastIs(visitor, 'progress', expected);
    await lastIs(member, 'progress', expected);
    assert.ok(Date.now() - start < 1000);

    ok(await t.paymentEvent('captured', paid));
    await settle();
    assert.equal(last(visitor, 'progress').amountRaised, 400);
  });

  test('reaching the goal says that it is closed', async () => {
    const campaign = await money();
    const client = await watcher(campaign);
    await donate(campaign, 1000);
    await lastIs(client, 'progress', {
      slug: campaign.slug,
      status: 'closed',
      amountRaised: 1000,
    });
  });

  test('many donations at once end with the right total', async () => {
    const campaign = await money({ amountNeeded: 100000 });
    const client = await watcher(campaign);
    const orders = [];
    for (let i = 0; i < 20; i++) orders.push(await order(campaign, 100 + i));
    await Promise.all(orders.map((paid) => t.paymentEvent('captured', paid)));
    await until(() => last(client, 'progress').amountRaised === 2190);
    await settle();
    const totals = messages(client, 'progress').map((m) => m.amountRaised);
    assert.equal(totals.at(-1), 2190);
    // Never backwards on the way there
    assert.deepEqual(
      totals,
      totals.toSorted((a, b) => a - b),
    );
  });

  test('slow answers from the database stay in order', async (context) => {
    const progress = require('../services/campaignProgress');
    const campaign = await money();
    const client = await watcher(campaign);
    const { read } = progress;
    let delay = 200;
    context.mock.method(progress, 'read', async (id) => {
      const values = await read(id);
      const wait = delay;
      delay = 0;
      await sleep(wait);
      return values;
    });
    await donate(campaign, 100); // read at once, but slow to arrive
    await donate(campaign, 200);
    await until(() => last(client, 'progress').amountRaised === 300);
    await sleep(250);
    assert.equal(last(client, 'progress').amountRaised, 300);
  });

  test('joining and leaving', async () => {
    const campaign = await people();
    const client = await watcher(campaign);
    const values = (participantCount) => ({
      slug: campaign.slug,
      status: 'active',
      participantCount,
    });
    ok(await join(campaign, donor));
    await lastIs(client, 'progress', values(1));
    ok(await join(campaign, helper));
    await lastIs(client, 'progress', values(2));
    ok(await leave(campaign, donor));
    await lastIs(client, 'progress', values(1));
  });

  test('pledging, cancelling, changing and collecting', async () => {
    const campaign = await goods({
      items: [
        { name: 'Rice', needed: 10 },
        { name: 'Lentils', needed: 5 },
      ],
    });
    const client = await watcher(campaign);
    const values = (rice, lentils, status = 'active') => ({
      slug: campaign.slug,
      status,
      items: [
        { name: 'Rice', needed: 10, received: rice[0], pledged: rice[1] },
        {
          name: 'Lentils',
          needed: 5,
          received: lentils[0],
          pledged: lentils[1],
        },
      ],
    });
    const first = await pledge(campaign, 4);
    await lastIs(client, 'progress', values([0, 4], [0, 0]));
    ok(await finish('cancel', first, donor));
    await lastIs(client, 'progress', values([0, 0], [0, 0]));
    const second = await pledge(campaign, 4);
    ok(
      await t.request('PATCH', `/goods-donations/${second._id}`, {
        as: donor,
        body: { items: [{ item: 'Rice', quantity: 10 }] },
      }),
    );
    await lastIs(client, 'progress', values([0, 10], [0, 0]));
    ok(await finish('collect', second, creator));
    await lastIs(client, 'progress', values([10, 0], [0, 0]));
    ok(await finish('collect', await pledge(campaign, 5, 'Lentils'), creator));
    await lastIs(client, 'progress', values([10, 0], [5, 0], 'closed'));
  });

  test('a moderator closes it', async () => {
    const campaign = await money();
    const client = await watcher(campaign);
    ok(await moderate('close', campaign));
    await until(() => last(client, 'progress').status === 'closed');
  });

  test('only reaches people looking at that campaign', async () => {
    const [watched, other] = [
      await money({ title: 'The campaign people look at' }),
      await money({ title: 'Another campaign entirely' }),
    ];
    const [client, idle] = [await watcher(watched), await t.connect(donor)];
    await donate(other, 100);
    await settle();
    assert.equal(messages(client, 'progress').length, 1);
    assert.equal(messages(idle, 'progress').length, 0);
  });

  test('never has names, addresses or single amounts', async () => {
    const [a, b, c] = [
      await money({ amountRaised: 50 }),
      await people(),
      await goods(),
    ];
    const seen = await Promise.all(
      [a, b, c].map((each) => watcher(each, helper)),
    );
    await donate(a, 333);
    ok(await join(b, donor));
    ok(await finish('collect', await pledge(c, 7), creator));
    await until(() => last(seen[0], 'progress').amountRaised === 383);
    await until(() => last(seen[1], 'progress').participantCount === 1);
    await until(() => last(seen[2], 'progress').items[0].received === 7);
    const all = JSON.stringify(seen.map(({ received }) => received));
    assert.doesNotMatch(all, /Secret|333|@|testbank/);
    for (const { id } of [creator, donor, helper]) assert.ok(!all.includes(id));
  });
});

describe('what can be watched', () => {
  test('only public campaigns, whoever asks', async () => {
    const hidden = [
      await money({ status: 'pending' }),
      await money({ status: 'flagged' }),
      await money({ status: 'rejected' }),
      await money({ isDeleted: true }),
    ];
    for (const as of [undefined, donor, creator, moderator, admin]) {
      const client = await t.connect(as);
      for (const { slug } of [...hidden, { slug: 'does-not-exist' }]) {
        assert.deepEqual(await watch(client, slug), { watching: false });
      }
      assert.deepEqual(messages(client, 'progress'), []);
      client.disconnect();
    }
    for (const { _id } of hidden) {
      assert.ok(!rooms().has(`campaign:${_id}`));
    }
  });

  test('nothing is sent once it is hidden', async () => {
    const campaign = await money();
    const client = await watcher(campaign);
    const paid = await order(campaign, 100);
    ok(await moderate('flag', campaign));
    ok(await t.paymentEvent('captured', paid)); // was already being paid
    await settle();
    assert.equal(messages(client, 'progress').length, 1);

    // Back again, with the donation from the meantime
    ok(await moderate('reinstate', campaign));
    await until(() => last(client, 'progress').amountRaised === 100);
  });

  test('nonsense is refused and harms nobody', async () => {
    const campaign = await money();
    const client = await watcher(campaign);
    const nonsense = [
      { $ne: null },
      { slug: campaign.slug },
      [campaign.slug],
      '',
      ' ',
      null,
      true,
      42,
      `campaign:${campaign._id}`,
      String(campaign._id),
      `user:${donor.id}`,
      'x'.repeat(5000),
    ];
    for (const value of nonsense) {
      assert.deepEqual(await watch(client, value), { watching: false });
    }
    client.emit('watch');
    client.emit('watch', campaign.slug, 'not a function');
    client.emit('watch', campaign.slug, { a: 1 }, null);
    client.emit('join', `user:${donor.id}`);
    client.emit('progress', { slug: campaign.slug, amountRaised: 9 });
    client.emit('notifications', { unread: 9 });
    assert.deepEqual(await watch(client, campaign.slug), { watching: true });
    assert.ok(client.connected);
  });

  test('one campaign at a time, through 20 pages', async () => {
    const campaigns = [];
    for (let i = 0; i < 20; i++) campaigns.push(await money());
    const client = await t.connect();
    for (const { slug } of campaigns) {
      assert.deepEqual(await watch(client, slug), { watching: true });
      await watch(client, null);
    }
    for (const { slug } of campaigns) client.emit('watch', slug);
    await until(() => last(client, 'progress')?.slug === campaigns[19].slug);
    await settle();
    const watched = [...rooms().keys()].filter((r) => r.includes('campaign'));
    assert.deepEqual(watched, [`campaign:${campaigns[19]._id}`]);
    assert.equal(t.getIo().sockets.sockets.size, 1);
    assert.equal(t.getIo().engine.clientsCount, 1);

    await watch(client, null);
    assert.ok(![...rooms().keys()].some((r) => r.includes('campaign')));
    client.disconnect();
    await until(() => rooms().size === 0, 'everything to be cleaned up');
  });

  test('leaving while the campaign is looked up leaves nothing', async () => {
    const campaign = await money();
    for (let i = 0; i < 10; i++) {
      const client = await t.connect(donor);
      client.emit('watch', campaign.slug);
      await sleep(i / 2);
      client.disconnect();
    }
    await settle();
    assert.equal(rooms().size, 0);
  });

  test('a flood of requests is cut off', async () => {
    const client = await watcher(await money());
    for (let i = 0; i < 200; i++) client.emit('watch', 'does-not-exist');
    await until(() => !client.connected, 'the disconnect');
  });

  test('a huge message is cut off', async () => {
    const client = await t.connect();
    client.emit('watch', 'x'.repeat(100_000));
    await until(() => !client.connected, 'the disconnect');
  });
});

describe('notifications', () => {
  const newest = async (user) => {
    const found = await Notification.findOne({ recipient: user.id }).sort(
      '-createdAt -_id',
    );
    return found?._id.toString() ?? null;
  };
  const isUpToDate = async (client, user, unread) =>
    lastIs(client, 'notifications', {
      unread,
      newest: await newest(user),
      total: await Notification.countDocuments({ recipient: user.id }),
    });

  test('reach that user only, on every open page', async () => {
    await Notification.deleteMany();
    const campaign = await people();
    const everyone = {
      visitor: await t.connect(),
      donor: await t.connect(donor),
      moderator: await t.connect(moderator),
      admin: await t.connect(admin),
      creator: await t.connect(creator),
      again: await t.connect(creator),
    };
    // Everyone logged in starts with their own count
    for (const name of ['donor', 'moderator', 'admin', 'creator', 'again']) {
      await lastIs(everyone[name], 'notifications', {
        unread: 0,
        newest: null,
        total: 0,
      });
      everyone[name].received.length = 0;
    }

    ok(await join(campaign, helper));
    await isUpToDate(everyone.creator, creator, 1);
    await isUpToDate(everyone.again, creator, 1);
    ok(await join(campaign, donor));
    await isUpToDate(everyone.creator, creator, 2);
    await settle();
    for (const name of ['visitor', 'donor', 'moderator', 'admin']) {
      assert.deepEqual(everyone[name].received, [], name);
    }
  });

  test('someone watching the campaign does not get them', async () => {
    const campaign = await money();
    const client = await watcher(campaign, helper);
    await until(() => last(client, 'notifications'));
    client.received.length = 0;
    await donate(campaign, 100);
    await until(() => last(client, 'progress'));
    await settle();
    assert.deepEqual(messages(client, 'notifications'), []);
  });

  test('reading them updates the other pages', async () => {
    await Notification.deleteMany();
    const campaign = await people();
    ok(await join(campaign, helper));
    ok(await join(campaign, donor));
    const client = await t.connect(creator);
    await isUpToDate(client, creator, 2);
    const id = await newest(creator);
    ok(await t.request('PATCH', `/notifications/${id}/read`, { as: creator }));
    await isUpToDate(client, creator, 1);
    ok(await t.request('PATCH', '/notifications/read-all', { as: creator }));
    await isUpToDate(client, creator, 0);
  });

  test('so does deleting them', async () => {
    await Notification.deleteMany();
    const campaign = await people();
    for (const as of [helper, donor, moderator]) ok(await join(campaign, as));
    const client = await t.connect(creator);
    await isUpToDate(client, creator, 3);
    const id = await newest(creator);
    ok(await t.request('DELETE', `/notifications/${id}`, { as: creator }));
    await isUpToDate(client, creator, 2);
    assert.notEqual(last(client, 'notifications').newest, id);
    ok(await t.request('DELETE', '/notifications', { as: creator }));
    await isUpToDate(client, creator, 0);
    assert.equal(last(client, 'notifications').total, 0);
  });
});

describe('logins', () => {
  /** Does this connection get the notifications of a user, now or later? */
  const isLoggedIn = async (client, { id } = donor) => {
    await settle();
    live.notificationsChanged(id);
    await settle();
    return messages(client, 'notifications').length > 0;
  };
  const isCutOff = (client) => until(() => !client.connected, 'the disconnect');

  test('without a valid one, people are visitors', async () => {
    const campaign = await money();
    const sign = (fields, secret = process.env.JWT_SECRET_KEY) =>
      jwt.sign({ id: donor.id, ...fields }, secret);
    const deactivated = await t.makeUser('user', { isDeleted: true });
    const changed = await t.makeUser('user', {
      passwordChangedAt: new Date(Date.now() + 60_000),
    });
    const erased = {
      id: '64b000000000000000000000',
      token: jwt.sign(
        { id: '64b000000000000000000000' },
        process.env.JWT_SECRET_KEY,
      ),
    };
    const logins = [
      { token: 'nonsense' },
      { token: '' },
      { token: sign({ exp: 1 }) },
      { token: sign({}, 'another-secret') },
      deactivated,
      changed,
      erased,
    ].map((login) => ({ id: donor.id, ...login }));
    await Promise.all(
      logins.map(async (login, i) => {
        const client = await t.connect(login);
        assert.equal(await isLoggedIn(client, login), false, `login ${i}`);
        assert.deepEqual(await watch(client, campaign.slug), {
          watching: true,
        });
      }),
    );
    assert.equal(await isLoggedIn(await t.connect(donor)), true);
  });

  test('logging out ends that login, not the ones elsewhere', async () => {
    const phone = await t.signUp('Phone');
    const laptop = {
      token: t.readToken(ok(await t.login(phone.email))),
    };
    const [a, b, c] = [
      await t.connect(phone),
      await t.connect(phone),
      await t.connect(laptop),
    ];
    const stranger = await t.connect(donor);
    ok(await t.request('POST', '/users/logout', { as: phone }));
    await isCutOff(a);
    await isCutOff(b);
    await settle();
    assert.ok(c.connected);
    assert.ok(stranger.connected);
    // Logging out without being logged in disturbs nobody
    ok(await t.request('POST', '/users/logout'));
    ok(await t.request('POST', '/users/logout', { as: { token: 'x' } }));
    await settle();
    assert.ok(c.connected && stranger.connected);
  });

  test('changing the password ends all of them', async () => {
    const user = await t.signUp('Changer');
    const elsewhere = { token: t.readToken(await t.login(user.email)) };
    const [a, b] = [await t.connect(user), await t.connect(elsewhere)];
    const change = (passwordCurrent) =>
      t.request('PATCH', '/users/updatePassword', {
        as: user,
        body: {
          passwordCurrent,
          password: 'NewPassword1',
          passwordConfirm: 'NewPassword1',
        },
      });
    assert.equal((await change('wrong')).status, 403);
    await settle();
    assert.ok(a.connected && b.connected);

    const res = ok(await change(t.PASSWORD));
    await isCutOff(a);
    await isCutOff(b);
    assert.equal(await isLoggedIn(await t.connect(elsewhere)), false);
    const renewed = { token: t.readToken(res) };
    assert.equal(await isLoggedIn(await t.connect(renewed)), true);
  });

  test('so does resetting it by email', async () => {
    const user = await t.signUp('Resetter');
    const client = await t.connect(user);
    ok(
      await t.request('POST', '/users/forgotPassword', {
        body: { email: user.email },
      }),
    );
    const { message } = await t.emailTo(user.email);
    const [, code] = message.match(/reset-password#(\w+)/);
    ok(
      await t.request('PATCH', '/users/resetPassword', {
        body: {
          code,
          password: 'NewPassword1',
          passwordConfirm: 'NewPassword1',
        },
      }),
    );
    await isCutOff(client);
  });

  test('deactivating or deleting an account ends all of them', async () => {
    const [first, second] = [
      await t.signUp('Deactivated'),
      await t.signUp('Deleted'),
    ];
    const [a, b] = [await t.connect(first), await t.connect(second)];
    const path = `/admin/users/${first.id}/deactivate`;
    assert.equal((await t.request('PATCH', path, { as: donor })).status, 403);
    await settle();
    assert.ok(a.connected);

    ok(await t.request('PATCH', path, { as: admin }));
    await isCutOff(a);
    assert.ok(b.connected);
    ok(await t.request('DELETE', '/users/deleteMe', { as: second }));
    await isCutOff(b);
    assert.equal(await isLoggedIn(await t.connect(first)), false);
    assert.equal(await isLoggedIn(await t.connect(second)), false);
  });

  test('connecting while the password changes is no way around it', async (context) => {
    const user = await t.makeUser();
    // The user is looked up just before the change, the answer comes after it
    const { findById } = t.User;
    let release;
    const changed = new Promise((resolve) => {
      release = resolve;
    });
    const lookedUp = new Promise((resolve) => {
      context.mock.method(t.User, 'findById', (...args) => ({
        select: async (fields) => {
          const found = await findById.apply(t.User, args).select(fields);
          resolve();
          await changed;
          return found;
        },
      }));
    });
    const client = await t.connect(user);
    await lookedUp;
    live.endAllSessions(user.id);
    release();
    await isCutOff(client);
    assert.equal(await isLoggedIn(client, user), false);
  });

  test('a login that runs out ends its connection', async () => {
    // Not with expiresIn, which counts from the start of this second. The login
    // could then be over before the connection is there
    const token = jwt.sign(
      { id: donor.id, exp: Date.now() / 1000 + 1 },
      process.env.JWT_SECRET_KEY,
    );
    const [short, long] = [
      await t.connect({ token }),
      await t.connect({
        // Longer than a timer can wait
        token: jwt.sign({ id: donor.id }, process.env.JWT_SECRET_KEY, {
          expiresIn: '90d',
        }),
      }),
    ];
    assert.equal(await isLoggedIn(long), true);
    await isCutOff(short);
    assert.ok(long.connected);
  });
});

describe('the connection itself', () => {
  test('other websites cannot open one', async () => {
    for (const Origin of [
      'http://evil.test',
      'null',
      'http://frontend.test.evil',
    ]) {
      await assert.rejects(t.connect(donor, { headers: { Origin } }), Origin);
    }
  });

  test('is a WebSocket or nothing', async () => {
    await assert.rejects(t.connect(donor, { transports: ['polling'] }));
    const res = await t.open('/socket.io/?EIO=4&transport=polling');
    assert.equal(res.status, 400);
    assert.equal((await t.open('/socket.io/socket.io.js')).status, 400);
  });
});

describe('when live updates are broken', () => {
  test('payments and everything else still work', async (context) => {
    const progress = require('../services/campaignProgress');
    const [a, b, c] = [await money(), await people(), await goods()];
    const clients = await Promise.all(
      [a, b, c].map((each) => watcher(each, creator)),
    );
    const log = context.mock.method(console, 'error', () => {});
    const broken = () => {
      throw new Error('down');
    };
    context.mock.method(progress, 'read', broken);
    context.mock.method(Notification, 'countDocuments', async () => broken());

    const paid = await order(a, 1000);
    ok(await t.verifyPayment(donor, paid));
    ok(await t.paymentEvent('captured', paid));
    ok(await join(b, donor));
    ok(await leave(b, donor));
    ok(await moderate('close', b));
    ok(await finish('cancel', await pledge(c, 1), donor));
    ok(await finish('collect', await pledge(c, 10), creator));
    context.mock.restoreAll();

    const saved = await t.Campaign.findById(a._id);
    assert.deepEqual([saved.amountRaised, saved.status], [1000, 'closed']);
    const logged = JSON.stringify(log.mock.calls.map((x) => x.arguments));
    assert.match(logged, /down/);
    assert.doesNotMatch(logged, /Secret|@example/);

    // And they work again afterwards
    assert.ok(clients.every(({ connected }) => connected));
    const next = await money();
    assert.deepEqual(await watch(clients[0], next.slug), { watching: true });
    await donate(next, 5);
    await until(() => last(clients[0], 'progress').amountRaised === 5);
  });

  test('nobody is connected, or nothing was started', async () => {
    await donate(await money(), 100);
  });
});
