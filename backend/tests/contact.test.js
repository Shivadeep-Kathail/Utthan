const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const Notification = require('../models/notificationModel');

const PHONE = '9876543210';
const EMAIL = 'help@village.example';
const BOTH = { contactPhone: PHONE, contactEmail: EMAIL };
// Those of the creator's account, which are only for admins
const ACCOUNT = { phone: 8123456789, email: 'private-login@example.com' };
const SECRETS =
  /contactPhone|contactEmail|9876543210|help@village|8123456789|private-login/;

let creator, visitor, moderator, admin;

before(async () => {
  await t.start();
  [creator, visitor, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Asha Rao', ...ACCOUNT }),
    t.makeUser(),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
after(t.stop);

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res;
};
const refused = (res, status, message) => {
  assert.equal(res.status, status, res.text);
  assert.match(res.json.message, message);
};

const make = (fields, as = creator) => t.makeCampaign(as, fields);
const create = (fields, as = creator) =>
  t.request('POST', '/campaign', { as, body: t.campaignBody(fields) });
const edit = (campaign, body, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });
const openPage = (campaign, as) =>
  t.request('GET', `/campaign/${campaign.slug}`, { as });
const hasContact = async (campaign, as) =>
  ok(await openPage(campaign, as)).data.campaign.hasContact;
const openContact = (campaign, as = visitor) =>
  t.request('GET', `/campaign/${campaign.slug}/contact`, { as });

const reload = ({ _id }) =>
  t.Campaign.findById(_id).select(
    '+contactPhone +contactEmail +moderationHistory',
  );
const saved = async (campaign) => {
  const { contactPhone, contactEmail } = await reload(campaign);
  return { contactPhone, contactEmail };
};

describe('a phone number', () => {
  const INVALID = /contact phone must be an Indian mobile number/;

  for (const [name, text] of [
    ['with +91, a space and a dash', '+91 98765-43210'],
    ['with a 0 and a space', '098765 43210'],
    ['with a dash after +91', '+91-9876543210'],
    ['without anything else', PHONE],
    ['with spaces around it', `  ${PHONE} `],
    ['with a long dash', '98765–43210'],
    ['copied from a phone', '\u202a+91\u00a098765\u00a043210\u202c'],
  ]) {
    test(`${name} is stored as 10 digits`, async () => {
      const { campaign } = ok(await create({ contactPhone: text }), 201).data;
      assert.deepEqual(await saved(campaign), {
        contactPhone: PHONE,
        contactEmail: undefined,
      });

      const other = await make();
      ok(await edit(other, { contactPhone: text }));
      assert.equal((await saved(other)).contactPhone, PHONE);
    });
  }

  for (const [name, text] of [
    ['9 digits', '987654321'],
    ['11 digits', '98765432101'],
    ['one that starts with 5', '5876543210'],
    ['9 digits after a 0', '0987654321'],
    ['9 digits after +91', '+91 987654321'],
    ['one of another country', '+1 987 654 3210'],
    ['one with both +91 and 0', '+91 098765 43210'],
    ['letters', 'call me'],
    ['a second number', `${PHONE}, 9876543211`],
    ['Hindi digits', '९८७६५४३२१०'],
  ]) {
    test(`${name} is refused`, async () => {
      refused(await create({ contactPhone: text }), 400, INVALID);

      const campaign = await make(BOTH);
      refused(await edit(campaign, { contactPhone: text }), 400, INVALID);
      assert.deepEqual(await saved(campaign), BOTH);
    });
  }
});

describe('an email', () => {
  test('is stored without spaces around it, in small letters', async () => {
    const { campaign } = ok(
      await create({ contactEmail: '  Help@Village.Example ' }),
      201,
    ).data;
    assert.equal((await saved(campaign)).contactEmail, EMAIL);
  });

  for (const text of [
    'help',
    'help@village',
    'Asha <help@village.example>',
    'help@village.example, other@village.example',
    `help@${'a.'.repeat(130)}example`,
  ]) {
    test(`"${text.slice(0, 40)}" is refused`, async () => {
      const INVALID = /Please enter a valid contact email/;
      refused(await create({ contactEmail: text }), 400, INVALID);
      const campaign = await make();
      refused(await edit(campaign, { contactEmail: text }), 400, INVALID);
    });
  }
});

test('anything but text is refused, and removes nothing', async () => {
  const campaign = await make(BOTH);
  for (const field of ['contactPhone', 'contactEmail']) {
    for (const value of [{ a: 1 }, [PHONE], 9876543210, true]) {
      const message = new RegExp(`Invalid ${field}`);
      refused(await create({ [field]: value }), 400, message);
      refused(await edit(campaign, { [field]: value }), 400, message);
    }
  }
  assert.deepEqual(await saved(campaign), BOTH);
});

describe('which ones there are', () => {
  for (const [name, fields] of [
    ['only a phone', { contactPhone: PHONE }],
    ['only an email', { contactEmail: EMAIL }],
    ['both', BOTH],
  ]) {
    test(name, async () => {
      const { campaign } = ok(await create(fields), 201).data;
      await t.Campaign.updateOne({ _id: campaign._id }, { status: 'active' });

      assert.equal(await hasContact(campaign), true);
      const res = ok(await openContact(campaign));
      assert.deepEqual(res.data, fields);
      assert.equal(res.headers.get('cache-control'), 'no-store');
    });
  }

  test('neither, also when they were sent empty', async () => {
    for (const fields of [
      {},
      { contactPhone: '', contactEmail: '   ' },
      { contactPhone: null, contactEmail: null },
    ]) {
      const { campaign } = ok(await create(fields), 201).data;
      await t.Campaign.updateOne({ _id: campaign._id }, { status: 'active' });

      assert.equal(await hasContact(campaign), false);
      refused(await openContact(campaign), 404, /hasn't added contact details/);
      const { _doc } = await reload(campaign);
      assert.ok(!('contactPhone' in _doc) && !('contactEmail' in _doc));
    }
  });

  test('removing one keeps the other', async () => {
    for (const empty of ['', '  ', null]) {
      const campaign = await make(BOTH);
      ok(await edit(campaign, { contactPhone: empty }));
      assert.deepEqual(ok(await openContact(campaign)).data, {
        contactEmail: EMAIL,
      });

      ok(await edit(campaign, { contactPhone: PHONE, contactEmail: empty }));
      assert.deepEqual(ok(await openContact(campaign)).data, {
        contactPhone: PHONE,
      });

      ok(await edit(campaign, { contactPhone: empty }));
      assert.equal(await hasContact(campaign), false);
      refused(await openContact(campaign), 404, /hasn't added/);
    }
  });

  test('every type of campaign can have them', async () => {
    for (const type of [
      'fundraising',
      'participation',
      'goods-donation',
      'community-drive',
    ]) {
      const { campaign } = ok(await create({ type, ...BOTH }), 201).data;
      assert.deepEqual(await saved(campaign), BOTH, type);
    }
  });
});

describe('who gets them', () => {
  test('only people who are logged in', async () => {
    const campaign = await make(BOTH);
    const res = await openContact(campaign, null);
    assert.equal(res.status, 401);
    assert.doesNotMatch(res.text, SECRETS);
    for (const as of [visitor, creator, moderator, admin]) {
      assert.deepEqual(ok(await openContact(campaign, as)).data, BOTH);
    }
  });

  test('of a hidden campaign, only those who can see it', async () => {
    for (const status of ['pending', 'flagged', 'rejected']) {
      const campaign = await make({ status, ...BOTH });
      const res = await openContact(campaign);
      refused(res, 404, /No campaign found/);
      for (const as of [creator, moderator, admin]) {
        assert.deepEqual(ok(await openContact(campaign, as)).data, BOTH);
        assert.equal(await hasContact(campaign, as), true);
      }
    }
    const deleted = await make({ isDeleted: true, ...BOTH });
    for (const as of [visitor, creator, admin]) {
      refused(await openContact(deleted, as), 404, /No campaign found/);
    }
    refused(await openContact({ slug: 'never-there' }), 404, /No campaign/);
  });

  test('of a closed campaign, still everyone who is logged in', async () => {
    const campaign = await make({ status: 'closed', ...BOTH });
    assert.equal(await hasContact(campaign), true);
    assert.deepEqual(ok(await openContact(campaign)).data, BOTH);
  });

  test('nobody once the account of the creator is deactivated or erased', async () => {
    const leaving = await t.makeUser('user', { name: 'Ravi' });
    const active = await make(BOTH, leaving);
    // Unlike the active one it stays public
    const closed = await make({ status: 'closed', ...BOTH }, leaving);
    assert.equal(await hasContact(closed), true);

    ok(
      await t.request('PATCH', `/admin/users/${leaving.id}/deactivate`, {
        as: admin,
      }),
    );
    assert.equal((await openPage(active)).status, 404);
    for (const as of [visitor, moderator, admin]) {
      for (const campaign of [active, closed]) {
        assert.equal((await openContact(campaign, as)).status, 404);
      }
      assert.equal(await hasContact(closed, as), false);
    }
    assert.deepEqual(await saved(closed), BOTH, 'they are still stored');

    await t.User.deleteOne({ _id: leaving.id });
    assert.equal(await hasContact(closed), false);
    refused(await openContact(closed), 404, /hasn't added contact details/);
  });

  test('the phone and email of the account never stand in for them', async () => {
    const campaign = await make();
    const res = await openContact(campaign);
    refused(res, 404, /hasn't added contact details/);
    assert.doesNotMatch(res.text, SECRETS);
    // And nothing is copied from the account when a campaign is created
    const created = ok(await create({}), 201).data.campaign;
    assert.deepEqual(await saved(created), {
      contactPhone: undefined,
      contactEmail: undefined,
    });
  });
});

describe('changing them later', () => {
  const NEW = { contactPhone: '6000000001', contactEmail: 'new@village.org' };

  for (const status of ['pending', 'active', 'rejected', 'flagged', 'closed']) {
    for (const type of ['fundraising', 'participation']) {
      test(`${status} ${type}: no new review, and nobody is told`, async () => {
        const campaign = await make({ status, type, ...BOTH });
        if (type === 'participation' && status === 'active') {
          const path = `/campaign/${campaign.slug}/join`;
          ok(await t.request('POST', path, { as: visitor }), 201);
        }
        await Notification.deleteMany();

        for (const body of [
          { contactPhone: NEW.contactPhone },
          { contactEmail: NEW.contactEmail },
          { contactPhone: '', contactEmail: '' },
        ]) {
          const res = ok(await edit(campaign, body));
          assert.equal(res.data.campaign.status, status);
          assert.doesNotMatch(res.text, SECRETS);
          assert.doesNotMatch(res.text, /6000000001|new@village/);
        }
        const after = await reload(campaign);
        assert.equal(after.status, status);
        assert.equal(after.contactPhone, undefined);
        assert.equal(await Notification.countDocuments(), 0);
        // What a creator changes before the review is part of what is reviewed
        assert.deepEqual(
          after.moderationHistory.map(({ action, from, to, changed }) => [
            action,
            from,
            to,
            changed.join(),
          ]),
          status === 'pending'
            ? []
            : ['contactPhone', 'contactEmail', 'contactPhone,contactEmail'].map(
                (changed) => ['edit', status, status, changed],
              ),
        );
      });
    }
  }

  test('a rejected campaign is only sent back with something else', async () => {
    const campaign = await make({ status: 'rejected', ...BOTH });
    // The same number and address, also when they are written in another way
    ok(await edit(campaign, { contactPhone: `+91 ${PHONE}` }));
    ok(await edit(campaign, { contactEmail: EMAIL.toUpperCase() }));
    const before = await reload(campaign);
    assert.equal(before.status, 'rejected');
    assert.equal(before.moderationHistory.length, 0);

    ok(await edit(campaign, { ...NEW, title: 'Another title for it' }));
    const after = await reload(campaign);
    assert.equal(after.status, 'pending');
    assert.deepEqual(await saved(campaign), NEW);
  });

  test('the same ones are not a change', async () => {
    const campaign = await make(BOTH);
    const { updatedAt } = await reload(campaign);
    ok(
      await edit(campaign, {
        title: campaign.title,
        contactPhone: '098765 43210',
        contactEmail: ' HELP@village.example',
      }),
    );
    const after = await reload(campaign);
    assert.equal(after.moderationHistory.length, 0);
    assert.deepEqual(after.updatedAt, updatedAt);
  });

  test('another change keeps them', async () => {
    const campaign = await make(BOTH);
    ok(await edit(campaign, { title: 'Another title for it' }));
    ok(await edit(campaign, { tags: ['water'] }, admin));
    assert.deepEqual(await saved(campaign), BOTH);
  });

  test('is only for the creator and admins', async () => {
    const campaign = await make(BOTH);
    assert.equal((await edit(campaign, NEW, null)).status, 401);
    assert.equal((await edit(campaign, NEW, visitor)).status, 403);
    assert.equal((await edit(campaign, NEW, moderator)).status, 403);
    assert.deepEqual(await saved(campaign), BOTH);
    ok(await edit(campaign, NEW, admin));
    assert.deepEqual(await saved(campaign), NEW);
  });

  test('a closed or flagged campaign says what else can be changed', async () => {
    for (const status of ['closed', 'flagged']) {
      const body = { title: 'Another title for it', ...NEW };
      for (const [type, message] of [
        ['fundraising', /^Only payout and contact details can be changed on a/],
        ['participation', /^Only contact details can be changed on a/],
      ]) {
        const campaign = await make({ status, type, ...BOTH });
        refused(await edit(campaign, body), 409, message);
        assert.deepEqual(await saved(campaign), BOTH);
      }
    }
  });
});

describe('no other answer has them, nor those of the account', () => {
  const PLACE = { lng: 79.0882, lat: 21.1458 };
  const FIELDS = 'contactPhone,%2BcontactEmail,contactEmail,creator,title';
  let campaign;

  before(async () => {
    await t.Campaign.deleteMany();
    campaign = await make({ type: 'community-drive', ...BOTH });
    await make({ status: 'closed', ...BOTH });
    await make({ status: 'pending', ...BOTH });
  });

  test('lists, pages, tags and campaigns near a place', async () => {
    for (const as of [undefined, visitor, creator]) {
      for (const path of [
        '/campaign',
        `/campaign?fields=${FIELDS}`,
        '/campaign?fields=-title',
        '/campaign?sort=contactPhone',
        '/campaign/tags',
        `/campaign/${campaign.slug}`,
        '/stats',
      ]) {
        const res = ok(await t.request('GET', path, { as }));
        assert.doesNotMatch(res.text, SECRETS, path);
      }
      for (const body of [PLACE, { ...PLACE, fields: FIELDS }]) {
        const near = ok(
          await t.request('POST', '/campaign/nearby', { as, body }),
        );
        assert.ok(near.json.total > 0);
        assert.doesNotMatch(near.text, SECRETS);
      }
    }
    const page = ok(await openPage(campaign)).data.campaign;
    assert.equal(page.hasContact, true);
    assert.deepEqual(page.creator, { _id: creator.id, name: 'Asha Rao' });
  });

  test('they cannot be guessed by filtering on them', async () => {
    const count = async (path, as) =>
      ok(await t.request('GET', path, { as })).json.total;
    for (const [field, right] of Object.entries(BOTH)) {
      for (const value of [right, 'wrong']) {
        assert.equal(await count(`/campaign?${field}=${value}`), 2);
        const path = `/admin/campaigns?${field}=${value}`;
        assert.equal(await count(path, moderator), 3);
      }
    }
  });

  test('offers', async () => {
    const res = ok(
      await t.request('POST', '/offers/matches', {
        as: visitor,
        body: { lng: 79.0882, lat: 21.1458, money: true, time: true },
      }),
    );
    assert.match(res.text, new RegExp(campaign.slug), 'it was found');
    assert.doesNotMatch(res.text, SECRETS);
  });

  test('live updates', async () => {
    const client = await t.connect(visitor);
    await client.timeout(2000).emitWithAck('watch', campaign.slug);
    const path = `/campaign/${campaign.slug}/join`;
    ok(await t.request('POST', path, { as: visitor }), 201);
    const deadline = Date.now() + 2000;
    const joined = () =>
      client.received.some((one) =>
        /"participantCount":1/.test(JSON.stringify(one)),
      );
    while (!joined() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(joined(), JSON.stringify(client.received));
    assert.doesNotMatch(JSON.stringify(client.received), SECRETS);
  });

  test('notifications and the campaigns somebody has joined', async () => {
    ok(await edit(campaign, t.makeEvent({ inDays: 20 })));
    for (const path of ['/notifications', '/campaign/my-participations']) {
      const res = ok(await t.request('GET', path, { as: visitor }));
      assert.match(res.text, /A perfectly valid title/, path);
      assert.doesNotMatch(res.text, SECRETS, path);
    }
  });

  test('what creators get when they create, list, edit and end one', async () => {
    const created = ok(await create(BOTH), 201);
    const mine = ok(
      await t.request('GET', '/campaign/my-campaigns', { as: creator }),
    );
    const edited = ok(await edit(campaign, { contactPhone: '7000000001' }));
    const own = await make(BOTH);
    const ended = ok(
      await t.request('PATCH', `/campaign/${own.slug}/end`, { as: creator }),
    );
    for (const res of [created, mine, edited]) {
      assert.doesNotMatch(res.text, SECRETS);
      assert.doesNotMatch(res.text, /7000000001/);
    }
    // This one has the email of their own account, which nobody else gets
    const { creator: self, ...rest } = ended.data.campaign;
    assert.equal(self._id, creator.id);
    assert.doesNotMatch(JSON.stringify(rest), SECRETS);
  });

  test('what moderators and admins get', async () => {
    // They see the email of the account, and that a contact detail was changed
    const VALUES = /9876543210|help@village|8123456789/;
    const one = await make({ status: 'pending', ...BOTH });
    for (const as of [moderator, admin]) {
      for (const path of [
        '/admin/campaigns',
        `/admin/campaigns?fields=${FIELDS}`,
        '/admin/campaigns/pending',
        `/admin/campaigns/${one._id}`,
      ]) {
        const res = ok(await t.request('GET', path, { as }));
        assert.doesNotMatch(res.text, VALUES, path);
      }
    }
    const path = `/admin/campaigns/${one._id}/approve`;
    const approved = ok(
      await t.request('PATCH', path, { as: moderator, body: {} }),
    );
    assert.doesNotMatch(approved.text, VALUES);
  });
});
