const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const Notification = require('../models/notificationModel');

const REASON = 'The photos do not match the text';
const names = {};
let creator, donor, helper, moderator, admin;

const person = async (name, role = 'user') => {
  const user = await t.makeUser(role, { name });
  names[user.id] = name;
  return user;
};

before(async () => {
  await t.start();
  [creator, donor, helper, moderator, admin] = await Promise.all([
    person('Creator'),
    person('Donor'),
    person('Helper'),
    person('Moderator', 'moderator'),
    person('Admin', 'admin'),
  ]);
});
after(t.stop);
beforeEach(() => Notification.deleteMany());

/** Every notification that exists, for anyone: ['Creator: goal-reached', …] */
const sent = async () =>
  (await Notification.find().sort('_id')).map(
    ({ recipient, type }) => `${names[recipient]}: ${type}`,
  );
const only = async () => {
  const all = await Notification.find();
  assert.equal(all.length, 1);
  return all[0];
};

const ok = (res) => {
  assert.ok(res.status < 300, `${res.status} ${res.text}`);
  return res;
};
const moderate = (action, campaign, { as = moderator, reason } = {}) =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as,
    body: reason ? { reason } : {},
  });
const order = async (campaign, amount, as = donor) =>
  ok(await t.createOrder(as, campaign, amount)).data.order;
const join = (campaign, as) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as });
const leave = (campaign, as) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as });
const pledge = (campaign, quantity, as = donor) =>
  t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
    as,
    body: {
      items: [{ item: 'Rice', quantity }],
      address: '12 Secret Street',
      preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
    },
  });
const finish = (action, { data }, as) =>
  t.request('PATCH', `/goods-donations/${data.donation._id}/${action}`, { as });

const money = (fields) => t.makeCampaign(creator, fields);
const people = (fields) =>
  t.makeCampaign(creator, { type: 'participation', ...fields });
const goods = (fields) =>
  t.makeCampaign(creator, { type: 'goods-donation', ...fields });

describe('moderation tells the creator', () => {
  for (const [action, from, type, reason] of [
    ['approve', 'pending', 'campaign-approved'],
    ['reject', 'pending', 'campaign-rejected', REASON],
    ['reject', 'flagged', 'campaign-rejected', REASON],
    ['flag', 'active', 'campaign-flagged', REASON],
    ['reinstate', 'flagged', 'campaign-reinstated'],
    ['close', 'active', 'campaign-closed'],
  ]) {
    test(`${action} from ${from}`, async () => {
      for (const as of [moderator, admin]) {
        const campaign = await money({ status: from });
        ok(await moderate(action, campaign, { as, reason }));
        const notification = await only();
        assert.equal(notification.recipient.toString(), creator.id);
        assert.equal(notification.type, type);
        assert.ok(notification.text.includes(campaign.title));
        assert.equal(notification.text.includes(REASON), Boolean(reason));
        assert.ok(notification.link.startsWith(`/campaigns/${campaign.slug}`));
        assert.equal(notification.readAt, null);
        await Notification.deleteMany();
      }
    });
  }

  test('two moderators at once: one notification', async () => {
    const campaign = await money({ status: 'pending' });
    await Promise.all([
      moderate('approve', campaign),
      moderate('approve', campaign, { as: admin }),
      moderate('reject', campaign, { reason: REASON }),
    ]);
    assert.equal((await sent()).length, 1);
  });

  test('approving a campaign that is already complete', async (context) => {
    const campaign = await money({ status: 'pending', amountRaised: 1000 });
    const save = Notification.insertMany.bind(Notification);
    const states = [];
    context.mock.method(Notification, 'insertMany', async (...args) => {
      states.push((await t.Campaign.findById(campaign._id)).status);
      return save(...args);
    });
    ok(await moderate('approve', campaign));
    assert.deepEqual(states, ['closed', 'closed']); // everything else is done
    assert.deepEqual(await sent(), [
      'Creator: campaign-approved',
      'Creator: goal-reached',
    ]);
  });

  test('closing also tells everyone who is taking part', async () => {
    const campaign = await people();
    const other = await people();
    const gone = await person('Gone');
    for (const as of [donor, helper, gone]) ok(await join(campaign, as));
    ok(await leave(campaign, gone));
    ok(await join(other, admin));
    await Notification.deleteMany();

    ok(await moderate('close', campaign));
    assert.deepEqual((await sent()).sort(), [
      'Creator: campaign-closed',
      'Donor: joined-campaign-closed',
      'Helper: joined-campaign-closed',
    ]);
  });

  test('refused actions tell nobody', async () => {
    const campaign = await money();
    const refused = [
      await moderate('approve', campaign),
      await moderate('reject', campaign, { reason: REASON }),
      await moderate('flag', campaign, { reason: 'short' }),
      await moderate('flag', campaign, { as: donor, reason: REASON }),
      await moderate('close', campaign, { as: creator }),
    ];
    assert.ok(refused.every(({ status }) => status >= 400));
    assert.deepEqual(await sent(), []);
  });

  test('deactivating a creator tells them about each hidden campaign', async () => {
    const leaving = await person('Leaving');
    const own = (fields) => t.makeCampaign(leaving, fields);
    await own({ title: 'The first live campaign' });
    await own({ title: 'The second live campaign' });
    await own({ status: 'pending' });
    await own({ status: 'flagged' });
    await own({ isDeleted: true });
    ok(
      await t.request('PATCH', `/admin/users/${leaving.id}/deactivate`, {
        as: admin,
      }),
    );
    assert.deepEqual(await sent(), [
      'Leaving: campaign-flagged',
      'Leaving: campaign-flagged',
    ]);
    const texts = (await Notification.find()).map(({ text }) => text).join();
    assert.match(texts, /first live.*second live/);
    assert.match(texts, /account was deactivated/);
  });

  test('deleting your own account does the same', async () => {
    const leaving = await t.signUp('Closing');
    names[leaving.id] = 'Closing';
    await t.makeCampaign(leaving);
    ok(
      await t.request('DELETE', '/users/deleteMe', {
        as: leaving,
        body: { password: t.PASSWORD },
      }),
    );
    assert.deepEqual(await sent(), ['Closing: campaign-flagged']);
  });
});

describe('donations', () => {
  const BOTH = ['Creator: donation-received', 'Donor: donation-confirmed'];

  test('confirmed by the browser, then by Razorpay twice', async () => {
    const paid = await order(await money(), 500);
    assert.deepEqual(await sent(), []);
    ok(await t.verifyPayment(donor, paid));
    assert.deepEqual(await sent(), BOTH);
    ok(await t.paymentEvent('captured', paid));
    ok(await t.paymentEvent('captured', paid));
    ok(await t.verifyPayment(donor, paid));
    assert.deepEqual(await sent(), BOTH);
  });

  test('confirmed only by Razorpay', async () => {
    ok(await t.paymentEvent('captured', await order(await money(), 500)));
    assert.deepEqual(await sent(), BOTH);
  });

  test('confirmed by both at the same moment', async () => {
    const campaign = await money({ amountNeeded: 100000 });
    for (let i = 0; i < 5; i++) {
      const paid = await order(campaign, 500);
      const results = await Promise.all([
        t.verifyPayment(donor, paid),
        t.paymentEvent('captured', paid),
        t.verifyPayment(donor, paid),
        t.paymentEvent('captured', paid),
      ]);
      results.forEach(ok);
      assert.deepEqual(await sent(), BOTH);
      await Notification.deleteMany();
    }
  });

  test('a failed attempt tells nobody, the next one counts', async () => {
    const paid = await order(await money(), 500);
    ok(await t.paymentEvent('failed', paid));
    assert.deepEqual(await sent(), []);
    ok(await t.paymentEvent('captured', paid, { id: 'pay_second_try' }));
    assert.deepEqual(await sent(), BOTH);
  });

  test('what they say', async () => {
    const campaign = await money({ amountNeeded: 500000 });
    ok(await t.verifyPayment(donor, await order(campaign, 125000)));
    const [received, confirmed] = await Notification.find().sort('_id');
    assert.equal(
      received.text,
      `Donor donated ₹1,25,000 to "${campaign.title}".`,
    );
    assert.equal(received.link, `/campaigns/${campaign.slug}`);
    assert.match(confirmed.text, /₹1,25,000.*Thank you/);
    assert.equal(confirmed.link, '/dashboard?tab=donations');
  });

  test('reaching the goal, also with two donations at once', async () => {
    const campaign = await money({ amountNeeded: 1000 });
    const orders = [await order(campaign, 1000), await order(campaign, 1000)];
    await Promise.all(orders.map((paid) => t.paymentEvent('captured', paid)));
    assert.deepEqual((await sent()).sort(), [
      'Creator: donation-received',
      'Creator: donation-received',
      'Creator: goal-reached',
      'Donor: donation-confirmed',
      'Donor: donation-confirmed',
    ]);
  });

  test('a campaign that was removed or erased meanwhile', async () => {
    const campaign = await money();
    const orders = [await order(campaign, 100), await order(campaign, 100)];
    await t.Campaign.updateOne({ _id: campaign._id }, { isDeleted: true });
    ok(await t.paymentEvent('captured', orders[0]));
    assert.deepEqual(await sent(), BOTH);
    const received = await Notification.findOne({ type: 'donation-received' });
    assert.equal(received.link, undefined); // its page can't be opened

    await Notification.deleteMany();
    await t.Campaign.deleteOne({ _id: campaign._id });
    ok(await t.paymentEvent('captured', orders[1]));
    assert.deepEqual(await sent(), ['Donor: donation-confirmed']);
  });
});

describe('pledges', () => {
  test('received, then cancelled', async () => {
    const campaign = await goods();
    const made = ok(await pledge(campaign, 4));
    const notification = await only();
    assert.equal(notification.type, 'pledge-received');
    assert.equal(notification.recipient.toString(), creator.id);
    assert.match(notification.text, /^Donor pledged 4 × Rice for /);
    assert.doesNotMatch(notification.text, /Secret Street/);

    const results = await Promise.all([
      finish('cancel', made, donor),
      finish('cancel', made, donor),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    assert.deepEqual(await sent(), [
      'Creator: pledge-received',
      'Creator: pledge-cancelled',
    ]);
  });

  test('both open that pledge, on the page of its campaign', async () => {
    const campaign = await goods();
    const made = ok(await pledge(campaign, 4));
    ok(await pledge(campaign, 2));
    ok(await finish('cancel', made, donor));
    const page = `/campaigns/${campaign.slug}?pledge=`;
    const links = (await Notification.find().sort('_id')).map((n) => n.link);
    assert.equal(links[0], page + made.data.donation._id);
    assert.notEqual(links[1], links[0]);
    assert.equal(links[2], links[0]);

    // A deleted campaign has no page
    const last = ok(await pledge(campaign, 1));
    await t.Campaign.updateOne({ _id: campaign._id }, { isDeleted: true });
    await Notification.deleteMany();
    ok(await finish('cancel', last, donor));
    assert.equal((await only()).link, undefined);
  });

  test('collected, and the goal reached', async () => {
    const campaign = await goods();
    const pledges = [
      ok(await pledge(campaign, 4)),
      ok(await pledge(campaign, 6)),
    ];
    await Notification.deleteMany();
    await Promise.all([
      finish('collect', pledges[0], creator),
      finish('collect', pledges[0], creator),
    ]);
    assert.deepEqual(await sent(), ['Donor: pledge-collected']);
    ok(await finish('collect', pledges[1], creator));
    assert.deepEqual(await sent(), [
      'Donor: pledge-collected',
      'Donor: pledge-collected',
      'Creator: goal-reached',
    ]);
  });

  test('cancelled and collected at once: only what really happened', async () => {
    for (let i = 0; i < 5; i++) {
      const made = ok(await pledge(await goods(), 1));
      await Notification.deleteMany();
      const [cancelled] = await Promise.all([
        finish('cancel', made, donor),
        finish('collect', made, creator),
      ]);
      assert.deepEqual(await sent(), [
        cancelled.status === 200
          ? 'Creator: pledge-cancelled'
          : 'Donor: pledge-collected',
      ]);
      await Notification.deleteMany();
    }
  });

  test('released: the donor is told', async () => {
    const campaign = await goods();
    const made = ok(await pledge(campaign, 4));
    await Notification.deleteMany();
    await Promise.all([
      finish('release', made, creator),
      finish('release', made, creator),
    ]);
    assert.deepEqual(await sent(), ['Donor: pledge-released']);
    const { text, link } = await only();
    assert.match(text, /4 × Rice/);
    assert.ok(text.includes(campaign.title));
    const { donation } = made.data;
    assert.equal(link, `/dashboard?tab=donations&pledge=${donation._id}`);
  });

  test('changed: the creator is told, unless nothing is different', async () => {
    const campaign = await goods();
    const { donation } = ok(await pledge(campaign, 4)).data;
    const change = (body) =>
      t.request('PATCH', `/goods-donations/${donation._id}`, {
        as: donor,
        body,
      });
    await Notification.deleteMany();
    for (const same of [
      {},
      { address: ` ${donation.address} ` },
      { preferredCollectionDate: donation.preferredCollectionDate },
      { items: [{ item: 'rice', quantity: 4 }] },
    ]) {
      ok(await change(same));
      assert.deepEqual(await sent(), [], JSON.stringify(same));
    }

    for (const different of [
      { address: '1 Hidden Lane' },
      { preferredCollectionDate: new Date(Date.now() + 2 * 864e5) },
      { items: [{ item: 'Rice', quantity: 5 }] },
    ]) {
      ok(await change(different));
      const notification = await only();
      assert.equal(notification.type, 'pledge-changed');
      assert.equal(notification.recipient.toString(), creator.id);
      assert.equal(
        notification.link,
        `/campaigns/${campaign.slug}?pledge=${donation._id}`,
      );
      assert.doesNotMatch(notification.text, /Hidden Lane/);
      await Notification.deleteMany();
    }
    assert.equal((await change({ items: [] })).status, 400);
    assert.deepEqual(await sent(), []);
  });

  test('an item that ends with a full stop gets no second one', async () => {
    const item = 'Books, pens etc.';
    const body = {
      items: [{ item, quantity: 4 }],
      address: '12 Secret Street',
      preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
    };
    const campaign = await goods({ items: [{ name: item, needed: 10 }] });
    const made = ok(
      await t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
        as: donor,
        body,
      }),
    );
    await Notification.deleteMany();

    const path = `/goods-donations/${made.data.donation._id}`;
    const items = [{ item, quantity: 5 }];
    ok(await t.request('PATCH', path, { as: donor, body: { items } }));
    assert.match((await only()).text, /is now 5 × Books, pens etc\. Open it/);
    await Notification.deleteMany();

    ok(await finish('release', made, creator));
    assert.match((await only()).text, /of 5 × Books, pens etc\. It won't/);
  });

  test('the account of the donor is closed: only creators waiting are told', async () => {
    const leaving = await person('Leaving');
    const [first, second] = [await goods(), await goods()];
    ok(await finish('collect', ok(await pledge(second, 1, leaving)), creator));
    ok(await pledge(first, 4, leaving));
    await Notification.deleteMany();
    const path = `/admin/users/${leaving.id}/deactivate`;
    ok(await t.request('PATCH', path, { as: admin }));
    const notification = await only();
    assert.equal(notification.type, 'pledge-cancelled');
    assert.equal(notification.recipient.toString(), creator.id);
    assert.match(notification.text, /4 × Rice.*account of Leaving/);
  });

  test('refused pledges tell nobody', async () => {
    const campaign = await goods();
    assert.equal((await pledge(campaign, 11)).status, 400);
    assert.equal((await pledge(campaign, 1, creator)).status, 400);
    assert.deepEqual(await sent(), []);
  });
});

describe('participants', () => {
  test('joining tells the creator once, leaving tells nobody', async () => {
    const campaign = await people();
    await Promise.all([join(campaign, donor), join(campaign, donor)]);
    const notification = await only();
    assert.equal(notification.type, 'participant-joined');
    assert.equal(notification.recipient.toString(), creator.id);
    assert.equal(notification.text, `Donor joined "${campaign.title}".`);
    ok(await leave(campaign, donor));
    assert.equal((await sent()).length, 1);
  });

  test('a full campaign is announced once, and again for a higher goal', async () => {
    const campaign = await people({ participantGoal: 1 });
    const goals = () => Notification.countDocuments({ type: 'goal-reached' });
    for (let i = 0; i < 3; i++) {
      ok(await join(campaign, donor));
      ok(await leave(campaign, donor));
    }
    assert.equal(await goals(), 1);

    await t.Campaign.updateOne({ _id: campaign._id }, { participantGoal: 2 });
    ok(await join(campaign, donor));
    assert.equal(await goals(), 1);
    ok(await join(campaign, helper));
    assert.equal(await goals(), 2);
  });

  test('two people race for the last place', async () => {
    const campaign = await people({ participantGoal: 1 });
    await Promise.all([join(campaign, donor), join(campaign, helper)]);
    assert.deepEqual(await sent(), [
      'Creator: participant-joined',
      'Creator: goal-reached',
    ]);
  });
});

describe('texts', () => {
  test('a very long name or list is shortened', async () => {
    const wordy = await person('N'.repeat(5000));
    const items = Array.from({ length: 30 }, (_, i) => ({
      name: `A rather long item name ${i}`,
      needed: 5,
    }));
    const campaign = await goods({ items });
    ok(
      await t.request('POST', `/goods-donations/campaigns/${campaign.slug}`, {
        as: wordy,
        body: {
          items: items.map(({ name }) => ({ item: name, quantity: 1 })),
          address: 'Nagpur',
          preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
        },
      }),
    );
    const { text } = await only();
    assert.ok(text.length < 400, `${text.length} characters`);
    assert.match(text, /and 27 more/);
  });

  test('never have an email address', async () => {
    const campaign = await people();
    ok(await join(campaign, donor));
    ok(await moderate('close', campaign));
    const all = JSON.stringify(await Notification.find());
    assert.doesNotMatch(all, /@/);
  });
});

describe('reading and deleting them', () => {
  const PATHS = (id) => [
    ['GET', '/notifications'],
    ['GET', '/notifications/unread-count'],
    ['PATCH', '/notifications/read-all'],
    ['PATCH', `/notifications/${id}/read`],
    ['DELETE', `/notifications/${id}`],
    ['DELETE', '/notifications'],
  ];
  const make = (user, count = 1, fields = {}) =>
    Notification.create(
      Array.from({ length: count }, (_, i) => ({
        recipient: user.id,
        type: 'participant-joined',
        title: `For ${user.name}`,
        text: `Number ${i}`,
        link: '/campaigns/x',
        ...fields,
      })),
      { ordered: true },
    );
  const list = async (as, query = '') =>
    ok(await t.request('GET', `/notifications${query}`, { as })).json;
  const read = (as, id) =>
    t.request('PATCH', `/notifications/${id}/read`, { as });
  const remove = (as, id) =>
    t.request('DELETE', `/notifications/${id}`, { as });
  const clear = (as, query = '') =>
    t.request('DELETE', `/notifications${query}`, { as });

  test('needs a login', async () => {
    const [mine] = await make(donor);
    for (const [method, path] of PATHS(mine._id)) {
      assert.equal((await t.request(method, path)).status, 401, path);
    }
    assert.equal((await only()).readAt, null);
  });

  test('everyone gets only their own, whatever their role', async () => {
    const everyone = [creator, donor, moderator, admin];
    for (const user of everyone) await make(user, 2);
    for (const user of everyone) {
      for (const query of [
        '',
        `?recipient=${helper.id}`,
        '?fields=recipient',
      ]) {
        const { data, total } = await list(user, query);
        assert.equal(total, 2);
        assert.equal(data.unread, 2);
        assert.ok(
          data.notifications.every((n) => n.title === `For ${user.name}`),
        );
        assert.ok(data.notifications.every((n) => n.recipient === undefined));
      }
    }
    assert.equal((await list(helper)).total, 0);
  });

  test("nobody can mark someone else's", async () => {
    const [theirs] = await make(donor);
    for (const as of [creator, helper, moderator, admin]) {
      const res = await read(as, theirs._id);
      assert.equal(res.status, 404);
      assert.doesNotMatch(res.text, /For Donor/);
      ok(await t.request('PATCH', '/notifications/read-all', { as }));
    }
    assert.equal((await only()).readAt, null);
  });

  test('marking one, again and twice at once', async () => {
    const [first] = await make(donor, 3);
    const res = ok(await read(donor, first._id));
    assert.equal(res.data.unread, 2);
    const { readAt } = res.data.notification;
    assert.ok(Date.now() - new Date(readAt) < 10000);
    for (const { data } of await Promise.all([
      read(donor, first._id),
      read(donor, first._id),
    ])) {
      assert.equal(data.unread, 2);
      assert.equal(data.notification.readAt, readAt); // the first time counts
    }
    const count = await t.request('GET', '/notifications/unread-count', {
      as: donor,
    });
    assert.deepEqual(count.data, { unread: 2 });
  });

  test('marking all', async () => {
    await make(donor, 3);
    await make(helper);
    const res = await t.request('PATCH', '/notifications/read-all', {
      as: donor,
    });
    assert.deepEqual([res.status, res.data], [200, { unread: 0 }]);
    assert.equal((await list(donor)).data.unread, 0);
    assert.equal((await list(helper)).data.unread, 1);
  });

  test('deleting one, also twice at once', async () => {
    const [first, second] = await make(donor, 3);
    ok(await read(donor, second._id));
    const results = await Promise.all([
      remove(donor, first._id),
      remove(donor, first._id),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 404]);
    const { data } = results.find(({ status }) => status === 200);
    assert.deepEqual(data, { unread: 1 });

    const res = ok(await remove(donor, second._id)); // was not unread
    assert.deepEqual(res.data, { unread: 1 });
    const left = await list(donor);
    assert.deepEqual(
      left.data.notifications.map(({ text }) => text),
      ['Number 2'],
    );
  });

  test("nobody can delete someone else's", async () => {
    const [theirs] = await make(donor);
    for (const as of [creator, helper, moderator, admin]) {
      const res = await remove(as, theirs._id);
      assert.equal(res.status, 404);
      assert.doesNotMatch(res.text, /For Donor/);
      ok(await clear(as));
      ok(await clear(as, `?recipient=${donor.id}`));
    }
    assert.equal((await only()).recipient.toString(), donor.id);
  });

  test('clearing all, except what came after the last one seen', async () => {
    await make(helper);
    await make(donor, 25);
    const seen = (await list(donor)).data.notifications[0].createdAt;
    const later = new Date(new Date(seen).getTime() + 1);
    await make(donor, 2, { createdAt: later });

    const res = ok(await clear(donor, `?until=${seen}`));
    assert.deepEqual(res.data, { unread: 2 });
    assert.equal((await list(donor)).total, 2);
    assert.deepEqual(ok(await clear(donor)).data, { unread: 0 });
    assert.equal((await list(donor)).total, 0);
    assert.deepEqual(ok(await clear(donor)).data, { unread: 0 }); // again
    assert.equal((await list(helper)).total, 1);
  });

  test('clearing until something that is not a time deletes nothing', async () => {
    await make(donor);
    for (const query of [
      '?until=',
      '?until=yesterday',
      '?until[$gte]=2020-01-01',
      '?until[gte]=2020-01-01',
      '?until=2099-01-01&until=2099-01-01',
    ]) {
      assert.equal((await clear(donor, query)).status, 400, query);
    }
    await only();
  });

  test('wrong and unknown ids', async () => {
    for (const act of [read, remove]) {
      assert.equal((await act(donor, 'nonsense')).status, 400);
      assert.equal((await act(donor, '64b000000000000000000000')).status, 404);
    }
  });

  test('newest first, page by page', async () => {
    await make(donor, 30);
    const pages = [
      await list(donor, '?limit=20'),
      await list(donor, '?limit=20&page=2'),
    ];
    assert.deepEqual(
      pages.map((p) => [
        p.results,
        p.total,
        p.page,
        p.totalPages,
        p.data.unread,
      ]),
      [
        [20, 30, 1, 2, 30],
        [10, 30, 2, 2, 30],
      ],
    );
    assert.deepEqual(
      pages.flatMap((p) => p.data.notifications.map(({ text }) => text)),
      Array.from({ length: 30 }, (_, i) => `Number ${29 - i}`),
    );
  });
});

describe('when notifications are broken', () => {
  for (const [name, failure] of [
    ['refused by the database', async () => Promise.reject(new Error('down'))],
    [
      'a mistake in the code',
      () => {
        throw new TypeError('oops');
      },
    ],
  ]) {
    test(`everything else still works: ${name}`, async (context) => {
      const campaign = await money({ status: 'pending' });
      const group = await people();
      const kitchen = await goods();
      context.mock.method(Notification, 'insertMany', failure);
      const log = context.mock.method(console, 'error', () => {});

      ok(await moderate('approve', campaign));
      const [first, second] = [
        await order(campaign, 400),
        await order(campaign, 600),
      ];
      ok(await t.verifyPayment(donor, first));
      ok(await t.paymentEvent('captured', second));
      ok(await join(group, donor));
      ok(await moderate('close', group));
      ok(await finish('cancel', ok(await pledge(kitchen, 1)), donor));
      ok(await finish('collect', ok(await pledge(kitchen, 10)), creator));

      const states = await t.Campaign.find({
        _id: { $in: [campaign._id, group._id, kitchen._id] },
      }).sort('_id');
      assert.deepEqual(
        states.map((c) => [c.status, c.amountRaised, c.participantCount]),
        [
          ['closed', 1000, 0],
          ['closed', 0, 1],
          ['closed', 0, 0],
        ],
      );
      assert.equal(states[2].items[0].received, 10);
      assert.deepEqual(await sent(), []);

      // Logged each time, without anything about the people involved
      assert.ok(log.mock.callCount() >= 8);
      const logged = JSON.stringify(log.mock.calls.map((c) => c.arguments));
      assert.match(logged, /down|oops/);
      assert.doesNotMatch(logged, /Donor|Creator|@example/);
    });
  }

  test('also when looking something up fails', async (context) => {
    const campaign = await money();
    const paid = await order(campaign, 500);
    context.mock.method(console, 'error', () => {});
    context.mock.method(t.Campaign, 'findById', () => {
      throw new Error('down');
    });
    ok(await t.verifyPayment(donor, paid));
    context.mock.restoreAll();
    const { amountRaised } = await t.Campaign.findById(campaign._id);
    assert.equal(amountRaised, 500);
  });
});

describe('getting rid of them', () => {
  test('after 90 days, by the database', { timeout: 30000 }, async () => {
    const at = (days) => new Date(Date.now() - days * 864e5);
    const base = { recipient: donor.id, title: 'x', text: 'x' };
    const type = 'participant-joined';
    await Notification.collection.insertMany([
      { ...base, type, text: 'old', createdAt: at(90.01) },
      { ...base, type, text: 'recent', createdAt: at(89.99) },
    ]);
    // MongoDB cleans up once a minute. Here it does so every second.
    const setInterval = (ttlMonitorSleepSecs) =>
      t.mongoose.connection.db
        .admin()
        .command({ setParameter: 1, ttlMonitorSleepSecs });
    await setInterval(1);
    try {
      while ((await Notification.countDocuments()) > 1) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    } finally {
      await setInterval(60);
    }
    assert.equal((await only()).text, 'recent');
  });

  test('when their owner is erased', async () => {
    const leaving = await person('Erased');
    await Notification.create({
      recipient: leaving.id,
      type: 'joined-campaign-closed',
      title: 'x',
      text: 'x',
    });
    await t.User.updateOne({ _id: leaving.id }, { isDeleted: true });
    ok(await t.request('DELETE', `/admin/users/${leaving.id}`, { as: admin }));
    assert.deepEqual(await sent(), []);
  });
});
