/**
 * Deleting an account for good: what is erased, what stays, and that nothing
 * brings it back. rateLimit.test.js has the limit on wrong passwords.
 */
const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const AiUse = require('../models/aiUseModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const { EMAIL_END, toDemoId } = require('../utils/demoAccounts');

const { Collection } = t.mongoose.mongo;
const NEW_PASSWORD = 'AnotherPassword456';

const PERSON = {
  name: 'Zubaida Quillon',
  email: 'zubaida@her-mailbox.example',
  googleId: '118822664400',
};
const PROFILE = { phone: 9123456780, image: '/uploads/face-of-zubaida.png' };
const PICKUP = '7 Lantern Lane, behind the blue gate';
const CONTACT = {
  contactPhone: '9988776655',
  contactEmail: 'reach-me@her-mailbox.example',
};
const BANK = {
  method: 'bank',
  accountHolderName: 'Z. Q. Holder',
  accountNumber: '50100098765432',
  ifsc: 'HDFC0001234',
};
const UPI = { method: 'upi', upiId: 'zubaida.q@herbank' };

// Everything that says who the person is, or where to find or pay them
const SECRETS = [
  ...Object.values(PERSON),
  ...Object.values(PROFILE).map(String),
  PICKUP,
  ...Object.values(CONTACT),
  BANK.accountHolderName,
  BANK.accountNumber,
  BANK.ifsc,
  UPI.upiId,
].map((secret) => secret.toLowerCase());

// All that is left of an account
const EMPTY_RECORD = [
  '_id',
  'createdAt',
  'deletedAt',
  'deletedBy',
  'email',
  'erasedAt',
  'isDeleted',
  'name',
  'role',
  'updatedAt',
];

let organiser, donor, moderator, admin;

before(() => t.start());
beforeEach(async () => {
  for (const Model of Object.values(t.mongoose.models)) {
    await Model.deleteMany({});
  }
  [organiser, donor, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Organiser' }),
    t.makeUser('user', { name: 'Donor' }),
    t.makeUser('moderator', { name: 'Moderator' }),
    t.makeUser('admin', { name: 'Admin' }),
  ]);
});
after(t.stop);

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res;
};
const logInWithGoogle = (password) =>
  t.request('POST', '/users/google', {
    body: {
      credential: t.google.signLogin({
        sub: PERSON.googleId,
        email: PERSON.email,
        name: PERSON.name,
      }),
      password,
    },
  });
const signUp = () => t.signUp(PERSON.name, { email: PERSON.email });
const signUpWithGoogle = async () => {
  const res = ok(await logInWithGoogle(), 201);
  return { id: res.data.user._id, token: t.readToken(res) };
};

const onUser = (action, user, as = admin, body = undefined) =>
  t.request('PATCH', `/admin/users/${user.id}/${action}`, { as, body });
const erase = (user, as = admin) =>
  t.request('DELETE', `/admin/users/${user.id}`, { as });
const onCampaign = (action, campaign, as = moderator) =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as,
    body: { reason: 'A reason that is long enough.' },
  });
const openPage = ({ slug }, as) =>
  t.request('GET', `/campaign/${slug}`, { as });
const edit = ({ slug }, as, body) =>
  t.request('PATCH', `/campaign/${slug}`, { as, body });
const statusOf = async ({ _id }) => (await t.Campaign.findById(_id)).status;

const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const pledge = async (campaign, as, quantity = 1) => {
  const res = await t.request(
    'POST',
    `/goods-donations/campaigns/${campaign.slug}`,
    {
      as,
      body: {
        address: PICKUP,
        items: [{ item: 'Rice', quantity }],
        preferredCollectionDate: tomorrow(),
      },
    },
  );
  return ok(res, 201).data.donation;
};
const finishPledge = (action, { _id }, as) =>
  t.request('PATCH', `/goods-donations/${_id}/${action}`, { as });
const order = async (campaign, as, amount = 500) =>
  ok(await t.createOrder(as, campaign, amount), 201).data.order;

/** Every record in the database, as { collection: records }. */
const readAll = async () => {
  const { db } = t.mongoose.connection;
  const names = (await db.listCollections().toArray()).map(({ name }) => name);
  const all = {};
  for (const name of names.sort()) {
    const records = await db.collection(name).find().sort({ _id: 1 }).toArray();
    if (records.length > 0) all[name] = JSON.parse(JSON.stringify(records));
  }
  return all;
};

/** The places of a record that have something of the person in them. */
const findSecrets = (value, place) => {
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, part]) =>
      findSecrets(part, Array.isArray(value) ? place : `${place}.${key}`),
    );
  }
  const text = String(value).toLowerCase();
  return SECRETS.some((secret) => text.includes(secret)) ? [place] : [];
};
const findTraces = async () => {
  const found = Object.entries(await readAll()).flatMap(([name, records]) =>
    findSecrets(records, name),
  );
  return [...new Set(found)].sort();
};

const readAccount = ({ id }) =>
  t.User.collection.findOne({ _id: new t.mongoose.Types.ObjectId(id) });
const expectEmptyRecord = async (user) => {
  const account = await readAccount(user);
  assert.deepEqual(Object.keys(account).sort(), EMPTY_RECORD);
  assert.equal(account.name, 'Deleted user');
  assert.match(account.email, /^[0-9a-f-]{36}@deleted\.invalid$/);
  assert.equal(account.role, 'user');
  return account;
};

/** Somebody who has done everything that one can do on Utthan. */
const makeLife = async () => {
  const person = await signUp();
  ok(await logInWithGoogle(t.PASSWORD));
  ok(
    await t.request('PATCH', '/users/updateMe', { as: person, body: PROFILE }),
  );
  ok(
    await t.request('POST', '/users/forgotPassword', {
      body: { email: PERSON.email },
    }),
  );
  await t.emailTo(PERSON.email);
  await AiUse.create({ user: person.id, day: new Date(), count: 2 });

  const own = {};
  for (const [name, fields] of Object.entries({
    pending: { status: 'pending' },
    active: { status: 'active', payoutDetails: UPI },
    flagged: { status: 'flagged' },
    rejected: { status: 'rejected' },
    closed: { status: 'closed' },
    deleted: { status: 'closed', isDeleted: true },
  })) {
    own[name] = await t.makeCampaign(person, {
      payoutDetails: BANK,
      ...CONTACT,
      ...fields,
    });
  }
  await t.Campaign.updateOne(
    { _id: own.closed._id },
    { description: `My name is ${PERSON.name}, and this is our story.` },
  );

  const others = {
    goods: await t.makeCampaign(organiser, {
      type: 'goods-donation',
      items: [{ name: 'Rice', needed: 100 }],
    }),
    money: await t.makeCampaign(organiser, { title: 'Books for a school' }),
    joined: await t.makeCampaign(organiser, { type: 'participation' }),
    finished: await t.makeCampaign(organiser, { type: 'participation' }),
  };
  const pledges = {
    pledged: await pledge(others.goods, person, 4),
    collected: await pledge(others.goods, person),
    released: await pledge(others.goods, person),
    cancelled: await pledge(others.goods, person),
  };
  ok(await finishPledge('collect', pledges.collected, organiser));
  ok(await finishPledge('release', pledges.released, organiser));
  ok(await finishPledge('cancel', pledges.cancelled, person));
  for (const campaign of [others.joined, others.finished]) {
    const path = `/campaign/${campaign.slug}/join`;
    ok(await t.request('POST', path, { as: person }), 201);
  }
  await t.Campaign.updateOne(
    { _id: others.finished._id },
    { status: 'closed' },
  );
  ok(await t.paymentEvent('captured', await order(others.money, person)));
  // Somebody else gives to the person, who is told about it
  ok(await t.paymentEvent('captured', await order(own.active, donor)));
  return { person, own, others, pledges };
};

/** Do something else before each write to the database. */
const interceptWrites = (ctx, intercept) => {
  for (const name of [
    'insertOne',
    'insertMany',
    'updateOne',
    'updateMany',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'findOneAndDelete',
    'bulkWrite',
  ]) {
    const write = Collection.prototype[name];
    ctx.mock.method(Collection.prototype, name, function (...args) {
      return intercept(
        `${this.collectionName}.${name}`,
        () => write.apply(this, args),
        args.at(-1)?.session,
      );
    });
  }
};

// Whatever the person wrote in a campaign stays, and what others were told
const MAY_STAY = ['campaigns.description', 'notifications.text'];

describe('nothing of the person is left', () => {
  const WHERE_IT_WAS = [
    'campaigns.contactEmail',
    'campaigns.contactPhone',
    'campaigns.description',
    'campaigns.payoutDetails.accountHolderName',
    'campaigns.payoutDetails.accountNumber',
    'campaigns.payoutDetails.ifsc',
    'campaigns.payoutDetails.upiId',
    'goodsdonations.address',
    'notifications.text',
    'users.email',
    'users.googleId',
    'users.image',
    'users.name',
    'users.phone',
  ];
  const isAbout = (user) => ({ recipient: user.id });

  for (const [name, leave] of Object.entries({
    'after deleting their own account': (person) => t.deleteMe(person),
    'after an admin erased the deactivated account': async (person) => {
      ok(await onUser('deactivate', person));
      assert.deepEqual(await findTraces(), WHERE_IT_WAS, 'still stored');
      return erase(person);
    },
  })) {
    test(name, async () => {
      const { person, own, others, pledges } = await makeLife();
      assert.deepEqual(await findTraces(), WHERE_IT_WAS);
      assert.ok((await Notification.countDocuments(isAbout(person))) > 0);
      const { createdAt } = await readAccount(person);

      ok(await leave(person), 204);
      assert.deepEqual(await findTraces(), MAY_STAY);
      const account = await expectEmptyRecord(person);
      assert.equal(account.isDeleted, true);
      assert.ok(account.erasedAt >= account.deletedAt);
      assert.deepEqual(account.createdAt, createdAt);
      assert.equal(await Notification.countDocuments(isAbout(person)), 0);
      assert.equal(await AiUse.countDocuments({ user: person.id }), 0);

      // What they gave and started still counts
      const totals = await t.Campaign.findById(others.money._id);
      assert.equal(totals.amountRaised, 500);
      assert.equal(await t.Donation.countDocuments({ donor: person.id }), 1);
      assert.equal(await statusOf(own.active), 'flagged');
      assert.equal(await statusOf(own.closed), 'closed');
      const states = {};
      for (const [was, { _id }] of Object.entries(pledges)) {
        states[was] = (await GoodsDonation.findById(_id)).status;
      }
      assert.deepEqual(states, {
        pledged: 'cancelled',
        collected: 'collected',
        released: 'released',
        cancelled: 'cancelled',
      });
      const places = await Participation.find({ participant: person.id });
      assert.deepEqual(
        places.map(({ campaign }) => String(campaign)),
        [String(others.finished._id)],
      );
    });
  }

  test('others see "Deleted user", and can still read and collect', async () => {
    const { person, own, others } = await makeLife();
    ok(await t.deleteMe(person), 204);

    const page = ok(await openPage(own.closed));
    assert.equal(page.data.campaign.creator.name, 'Deleted user');
    assert.equal(page.data.campaign.hasContact, false);
    assert.equal(page.data.campaign.creator.email, undefined);

    const pledges = ok(
      await t.request(
        'GET',
        `/goods-donations/campaigns/${others.goods.slug}`,
        {
          as: organiser,
        },
      ),
    ).data.donations;
    assert.equal(pledges.length, 4);
    for (const { donor: giver, address } of pledges) {
      assert.equal(giver.name, 'Deleted user');
      assert.equal(address, undefined);
    }
    // The organiser isn't told a name that nobody has any more
    const lost = await Notification.findOne({
      recipient: organiser.id,
      type: 'pledge-cancelled',
    }).sort('-_id');
    assert.match(lost.text, /^A pledge of 4 × Rice by Deleted user for /);
  });

  test('a campaign text can still be changed by an admin', async () => {
    const { person, own } = await makeLife();
    ok(await t.deleteMe(person), 204);
    const description = 'This is our story, now without any name in it. Enjoy!';
    ok(await edit(own.closed, admin, { description }));
    assert.equal(await statusOf(own.closed), 'closed');
    assert.deepEqual(await findTraces(), ['notifications.text']);

    for (const details of [CONTACT, { payoutDetails: BANK }]) {
      const res = await edit(own.closed, admin, details);
      assert.equal(res.status, 409, res.text);
      assert.match(res.json.message, /deleted/);
    }
    assert.deepEqual(await findTraces(), ['notifications.text']);
  });
});

describe('who is it?', () => {
  const expectRefused = async (user, body, status, message) => {
    const earlier = await readAll();
    const res = await t.deleteMe(user, body);
    assert.equal(res.status, status, res.text);
    assert.match(res.json.message, message);
    assert.equal(res.headers.get('set-cookie'), null, 'still logged in');
    assert.deepEqual(await readAll(), earlier);
  };

  test('people with a password type it in', async () => {
    const person = await signUp();
    for (const body of [
      undefined,
      {},
      { password: '' },
      { password: { text: t.PASSWORD } },
      { email: PERSON.email },
    ]) {
      const res = await t.request('DELETE', '/users/deleteMe', {
        as: person,
        body,
      });
      assert.equal(res.status, 400, res.text);
      assert.equal(res.json.message, 'Please enter your password.');
    }
    const wrong = { password: 'wrong-password', email: PERSON.email };
    await expectRefused(person, wrong, 403, /^This password is incorrect\.$/);

    const res = ok(await t.deleteMe(person), 204);
    assert.match(res.headers.get('set-cookie'), /^jwt=;/);
    ok(await t.request('GET', '/users/me', { as: person }), 401);
  });

  test('also when they use Google too', async () => {
    const person = await signUp();
    ok(await logInWithGoogle(t.PASSWORD));
    const typed = { email: PERSON.email };
    await expectRefused(person, typed, 400, /enter your password/);
    ok(await t.deleteMe(person), 204);
  });

  test('people who only use Google type their email address', async () => {
    const person = await signUpWithGoogle();
    const ask = /^Please enter your email address\.$/;
    await expectRefused(person, {}, 400, ask);
    await expectRefused(person, { password: t.PASSWORD }, 400, ask);
    await expectRefused(person, { email: [PERSON.email] }, 400, ask);
    for (const email of ['somebody@example.com', 'zubaida', organiser.email]) {
      await expectRefused(person, { email }, 403, /not the email address/);
    }
    // Written in another way, it is the same address
    const email = ` ${PERSON.email.toUpperCase()} `;
    ok(await t.deleteMe(person, { email }), 204);
    await expectEmptyRecord(person);
  });

  test('nobody can delete the account of somebody else', async () => {
    const person = await signUp();
    ok(await t.deleteMe(null), 401);
    for (const as of [organiser, moderator]) ok(await erase(person, as), 403);
    assert.equal((await readAccount(person)).name, PERSON.name);
  });
});

test('if one step fails, nothing is changed', async (ctx) => {
  const { person } = await makeLife();
  const earlier = await readAll();
  const failed = [];

  // Each write of the transaction fails once, just after it was done. When
  // there is none left to fail, the account is deleted
  for (let isDone = false; !isDone;) {
    let count = 0;
    interceptWrites(ctx, async (name, write, session) => {
      const result = await write();
      if (!session?.inTransaction()) return result;
      count++;
      if (count <= failed.length) return result;
      failed.push(name);
      throw new Error('The database has failed here.');
    });
    const failedBefore = failed.length;
    const res = await t.deleteMe(person);
    ctx.mock.restoreAll();

    isDone = failed.length === failedBefore;
    if (isDone) {
      ok(res, 204);
    } else {
      ok(res, 500);
      assert.equal(res.headers.get('set-cookie'), null);
      assert.deepEqual(await readAll(), earlier, failed.at(-1));
    }
  }

  // All collections that have something about the person
  const collections = failed.map((name) => name.split('.')[0]);
  assert.deepEqual([...new Set(collections)].sort(), [
    'aiuses',
    'campaigns',
    'goodsdonations',
    'notifications',
    'participations',
    'users',
  ]);
  assert.deepEqual(await findTraces(), MAY_STAY);
});

describe('a request at the same moment brings nothing back', () => {
  const details = { payoutDetails: BANK, ...CONTACT };
  const prepare = async () => {
    const person = await signUp();
    const campaign = await t.makeCampaign(person, { status: 'pending' });
    const goods = await t.makeCampaign(organiser, { type: 'goods-donation' });
    return { person, campaign, goods, open: await pledge(goods, person) };
  };
  const send = {
    'the profile': ({ person }) =>
      t.request('PATCH', '/users/updateMe', {
        as: person,
        body: { name: PERSON.name, ...PROFILE },
      }),
    'the password': ({ person }) =>
      t.request('PATCH', '/users/updatePassword', {
        as: person,
        body: {
          passwordCurrent: t.PASSWORD,
          password: NEW_PASSWORD,
          passwordConfirm: NEW_PASSWORD,
        },
      }),
    'connecting Google': () => logInWithGoogle(t.PASSWORD),
    'a new campaign': ({ person }) =>
      t.request('POST', '/campaign', {
        as: person,
        body: t.campaignBody(details),
      }),
    'a changed campaign': ({ person, campaign }) =>
      edit(campaign, person, details),
    'a campaign changed by an admin': ({ campaign }) =>
      edit(campaign, admin, details),
    'a new pledge': ({ person, goods }) =>
      t.request('POST', `/goods-donations/campaigns/${goods.slug}`, {
        as: person,
        body: {
          address: PICKUP,
          items: [{ item: 'Rice', quantity: 1 }],
          preferredCollectionDate: tomorrow(),
        },
      }),
    'a changed pledge': ({ person, open }) =>
      t.request('PATCH', `/goods-donations/${open._id}`, {
        as: person,
        body: { address: `${PICKUP}, second floor` },
      }),
  };
  const expectNothing = async (person) => {
    const traces = await findTraces();
    assert.deepEqual(
      traces.filter((place) => place !== 'notifications.text'),
      [],
    );
    await expectEmptyRecord(person);
  };

  for (const [name, request] of Object.entries(send)) {
    test(`${name}: let in before, saved after`, async (ctx) => {
      const life = await prepare();
      let deleted;
      interceptWrites(ctx, async (_, write) => {
        ctx.mock.restoreAll();
        deleted = await t.deleteMe(life.person);
        return write();
      });
      const res = await request(life);
      ok(deleted, 204);
      assert.ok(res.status >= 400 && res.status < 500, res.text);
      await expectNothing(life.person);
    });

    test(`${name}: both at once`, async () => {
      // A few times, because they don't meet in the same way every time
      for (let round = 0; round < 4; round++) {
        const life = await prepare();
        const [res, deleted] = await Promise.all([
          request(life),
          t.deleteMe(life.person),
        ]);
        assert.ok(res.status < 500, res.text);
        // A new password came first, so the old one was wrong by then
        if (deleted.status !== 204) {
          assert.equal(name, 'the password', deleted.text);
          const password = { password: NEW_PASSWORD };
          const as = { token: t.readToken(res) };
          ok(await t.deleteMe(as, password), 204);
        }
        await expectNothing(life.person);
        await t.User.deleteOne({ _id: life.person.id });
      }
    });
  }
});

describe('a campaign of an erased person', () => {
  test('never becomes public again', async () => {
    const { person, own } = await makeLife();
    ok(await t.deleteMe(person), 204);

    for (const as of [moderator, admin]) {
      for (const [action, campaigns] of Object.entries({
        approve: [own.pending],
        reinstate: [own.flagged, own.active],
      })) {
        for (const campaign of campaigns) {
          const res = await onCampaign(action, campaign, as);
          assert.equal(res.status, 409, res.text);
          // An admin can't help here, unlike with a deactivated account
          assert.match(res.json.message, /was deleted/);
          assert.doesNotMatch(res.json.message, /recover/);
        }
      }
    }

    // Also not in a roundabout way
    for (const campaign of Object.values(own)) {
      await onCampaign('soft-delete', campaign);
      ok(await onCampaign('restore', campaign));
      assert.equal((await onCampaign('approve', campaign)).status, 409);
      assert.equal((await onCampaign('approve', campaign, admin)).status, 409);
      ok(await edit(campaign, admin, { title: 'Another title by an admin' }));
      assert.equal(await statusOf(campaign), 'pending');
      assert.equal((await openPage(campaign)).status, 404);
    }
    assert.deepEqual(ok(await t.request('GET', '/campaign')).json.total, 4);
  });

  test('can still be rejected, and deleted for good', async () => {
    const { person, own } = await makeLife();
    ok(await t.deleteMe(person), 204);
    ok(await onCampaign('reject', own.pending));
    ok(await onCampaign('soft-delete', own.pending));
    const path = `/admin/campaigns/${own.pending._id}`;
    ok(await t.request('DELETE', path, { as: admin }), 204);
    // And nobody is told about it
    const told = await Notification.countDocuments({ recipient: person.id });
    assert.equal(told, 0);
  });

  test('is not approved at the moment when the account is deleted', async () => {
    for (let round = 0; round < 6; round++) {
      const person = await t.makeUser();
      const campaign = await t.makeCampaign(person, { status: 'pending' });
      const [approved, deleted] = await Promise.all([
        onCampaign('approve', campaign),
        t.deleteMe(person),
      ]);
      ok(deleted, 204);
      const expected = approved.status === 200 ? 'flagged' : 'pending';
      assert.equal(await statusOf(campaign), expected);
    }
  });
});

describe('a payment that was started before', () => {
  const tellsOf = async (user) =>
    (await Notification.find({ recipient: user.id })).map(({ text }) => text);

  test('by the person still counts, and brings nothing back', async () => {
    const person = await signUp();
    const campaign = await t.makeCampaign(organiser, { title: 'New benches' });
    const [paid, failing] = [
      await order(campaign, person),
      await order(campaign, person, 100),
    ];
    ok(await t.deleteMe(person), 204);

    ok(await t.paymentEvent('captured', paid));
    ok(await t.paymentEvent('captured', paid));
    ok(await t.paymentEvent('failed', failing));
    const { amountRaised } = await t.Campaign.findById(campaign._id);
    assert.equal(amountRaised, 500);
    const donations = await t.Donation.find({ donor: person.id }).sort(
      'amount',
    );
    assert.deepEqual(
      donations.map(({ status }) => status),
      ['failed', 'captured'],
    );
    assert.deepEqual(await tellsOf(person), []);
    assert.deepEqual(await tellsOf(organiser), [
      'Deleted user donated ₹500 to "New benches".',
    ]);
    assert.deepEqual(await findTraces(), []);
    await expectEmptyRecord(person);
  });

  test('to the person still counts, and the campaign stays hidden', async () => {
    const person = await signUp();
    const campaign = await t.makeCampaign(person, { amountNeeded: 500 });
    const paid = await order(campaign, donor);
    ok(await t.deleteMe(person), 204);

    ok(await t.verifyPayment(donor, paid));
    const saved = await t.Campaign.findById(campaign._id);
    assert.equal(saved.amountRaised, 500);
    assert.equal(saved.status, 'flagged');
    assert.deepEqual(await tellsOf(person), []);
    assert.equal((await tellsOf(donor)).length, 1);
    assert.deepEqual(await findTraces(), []);
  });
});

describe('demo accounts', () => {
  const refusal = "Demo accounts can't be deleted.";

  test('cannot be deleted, by nobody', async () => {
    const email = `asha${EMAIL_END}`;
    const demo = await t.makeUser('user', { _id: toDemoId(email), email });
    const earlier = await readAccount(demo);
    const res = await t.deleteMe(demo);
    assert.equal(res.status, 409, res.text);
    assert.equal(res.json.message, refusal);
    assert.deepEqual(await readAccount(demo), earlier);

    ok(await onUser('deactivate', demo));
    const erased = await erase(demo);
    assert.equal(erased.status, 409, erased.text);
    assert.equal(erased.json.message, refusal);
    ok(await onUser('recover', demo));
  });

  test('an address that only looks like one can', async () => {
    const email = `demo.example.com${EMAIL_END}.example.org`;
    ok(await t.deleteMe(await t.makeUser('user', { email })), 204);
  });

  test('a stranger with the address of one can, also by an admin', async () => {
    // Nobody has to confirm an address, and demoCampaigns.js needs it back
    const email = `kabir${EMAIL_END}`;
    for (const leave of [
      (stranger) => t.deleteMe(stranger),
      async (stranger) => {
        ok(await onUser('deactivate', stranger));
        return erase(stranger);
      },
    ]) {
      ok(await leave(await t.makeUser('user', { email })), 204);
      assert.equal(await t.User.exists({ email }), null);
    }
  });
});

describe('admins', () => {
  const list = async (query) =>
    ok(
      await t.request('GET', `/admin/users?${query}`, { as: admin }),
    ).data.users.map(({ name }) => name);

  test('see an empty record, and cannot find the person', async () => {
    const { person } = await makeLife();
    const away = await t.makeUser('user', { name: 'Away', isDeleted: true });
    assert.deepEqual(await list('search=quillon'), [PERSON.name]);
    ok(await t.deleteMe(person), 204);

    for (const text of ['quillon', 'her-mailbox', PERSON.email]) {
      assert.deepEqual(await list(`search=${text}`), [], text);
    }
    assert.deepEqual(await list('state=deleted'), ['Deleted user']);
    // Those that can be recovered
    assert.deepEqual(await list('state=deactivated'), [away.name]);

    const { user, activity } = ok(
      await t.request('GET', `/admin/users/${person.id}`, { as: admin }),
    ).data;
    assert.equal(user.name, 'Deleted user');
    assert.ok(user.erasedAt);
    assert.deepEqual(activity, {
      campaigns: 6,
      donations: 1,
      pledges: 4,
      participations: 1,
    });
  });

  test('cannot bring the account back, or change it', async () => {
    const person = await signUp();
    ok(await t.deleteMe(person), 204);
    const earlier = await readAccount(person);
    for (const [name, res] of Object.entries({
      recover: await onUser('recover', person),
      deactivate: await onUser('deactivate', person),
      role: await onUser('role', person, admin, { role: 'admin' }),
      erase: await erase(person),
    })) {
      assert.equal(res.status, 409, `${name}: ${res.text}`);
      assert.match(res.json.message, /was deleted/, name);
    }
    assert.deepEqual(await readAccount(person), earlier);
  });

  test('can still recover an account that is only deactivated', async () => {
    const person = await signUp();
    ok(await onUser('deactivate', person));
    ok(await onUser('recover', person));
    ok(await t.login(PERSON.email));
  });

  test('recovering and erasing at once: one of them wins', async () => {
    for (let round = 0; round < 6; round++) {
      const person = await t.makeUser('user', {
        isDeleted: true,
        createdAt: new Date(),
      });
      const [recovered, erased] = await Promise.all([
        onUser('recover', person),
        erase(person),
      ]);
      const results = [recovered.status, erased.status].join();
      assert.match(results, /^(200,409|409,204)$/);
      if (erased.status === 204) await expectEmptyRecord(person);
      else assert.ok((await readAccount(person)).password);
    }
  });

  test('who leave are no admins any more', async () => {
    const other = await t.makeUser('admin', { createdAt: new Date() });
    ok(await t.deleteMe(other), 204);
    await expectEmptyRecord(other);
  });
});

describe('the same person can come back as somebody new', () => {
  test('with a password', async () => {
    const { person } = await makeLife();
    ok(await t.deleteMe(person), 204);
    ok(await t.login(PERSON.email), 401);

    const again = await signUp();
    assert.notEqual(again.id, person.id);
    const mine = ok(await t.request('GET', '/donations/me', { as: again }));
    assert.equal(mine.json.results, 0);
    ok(await t.request('GET', '/users/me', { as: person }), 401);
    // And leave again
    ok(await t.deleteMe(again), 204);
    await expectEmptyRecord(again);
  });

  test('with Google', async () => {
    const person = await signUpWithGoogle();
    ok(await t.deleteMe(person, { email: PERSON.email }), 204);
    const again = await signUpWithGoogle();
    assert.notEqual(again.id, person.id);
  });
});
