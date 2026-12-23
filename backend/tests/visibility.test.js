const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

const BANK = {
  method: 'bank',
  accountHolderName: 'Secret Holder',
  accountNumber: '123456789012',
  ifsc: 'HDFC0001234',
};
const SECRETS = /payoutDetails|Secret Holder|123456789012|HDFC0001234/;

let creator, stranger, moderator, admin;
const campaigns = {};

before(async () => {
  await t.start();
  [creator, stranger, moderator, admin] = await Promise.all([
    t.makeUser('user', { name: 'Creator' }),
    t.makeUser(),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
  for (const status of ['pending', 'active', 'flagged', 'rejected', 'closed']) {
    campaigns[status] = await t.makeCampaign(creator, {
      title: `Campaign that is ${status}`,
      status,
      payoutDetails: BANK,
    });
  }
  campaigns.deleted = await t.makeCampaign(creator, {
    title: 'Campaign that is deleted',
    isDeleted: true,
    payoutDetails: BANK,
  });
});
after(t.stop);

describe('payout details stay private', () => {
  const queries = [
    'fields=%2BpayoutDetails',
    'fields=payoutDetails',
    'fields=title,payoutDetails',
    'fields=title,payoutDetails.accountNumber',
    'fields=-title',
    'fields[a]=payoutDetails',
    'sort=payoutDetails.accountNumber',
  ];

  for (const query of queries) {
    test(`?${query}`, async () => {
      const results = await Promise.all([
        t.request('GET', `/campaign?${query}`),
        t.request('GET', `/campaign?${query}`, { as: stranger }),
        t.request('GET', `/admin/campaigns?${query}`, { as: moderator }),
        t.request('GET', `/admin/campaigns/pending?${query}`, {
          as: moderator,
        }),
        t.request('GET', `/admin/campaigns?${query}`, { as: admin }),
      ]);
      for (const res of results) {
        assert.equal(res.status, 200);
        assert.ok(res.data.campaigns.length > 0);
        assert.doesNotMatch(res.text, SECRETS);
      }
    });
  }

  test('they cannot be guessed by filtering on them', async () => {
    const guess = (op, value) =>
      t.request('GET', `/campaign?payoutDetails.accountNumber[${op}]=${value}`);
    const [low, high] = [await guess('gte', '0'), await guess('gte', '9')];
    assert.equal(low.json.results, high.json.results);

    const asModerator = await t.request(
      'GET',
      '/admin/campaigns?payoutDetails.accountNumber=000000000',
      { as: moderator },
    );
    assert.equal(asModerator.json.total, 6);
  });

  test('only the creator and admins can read them', async () => {
    const path = `/campaign/${campaigns.active.slug}/payout-details`;
    const status = async (as) => (await t.request('GET', path, { as })).status;
    assert.equal(await status(), 401);
    assert.equal(await status(stranger), 403);
    assert.equal(await status(moderator), 403);
    assert.equal(await status(creator), 200);
    assert.equal(await status(admin), 200);
  });
});

describe('public list', () => {
  const titles = (res) => res.data.campaigns.map((c) => c.status).sort();

  test('shows active and closed campaigns only', async () => {
    const res = await t.request('GET', '/campaign');
    assert.deepEqual(titles(res), ['active', 'closed']);
    assert.equal(res.json.total, 2);
    assert.equal(res.json.totalPages, 1);
  });

  for (const status of ['pending', 'flagged', 'rejected']) {
    test(`?status=${status} finds nothing`, async () => {
      const res = await t.request('GET', `/campaign?status=${status}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.results, 0);
    });
  }

  test('?status=active narrows the list', async () => {
    const res = await t.request('GET', '/campaign?status=active');
    assert.deepEqual(titles(res), ['active']);
  });

  test('deleted campaigns cannot be requested', async () => {
    for (const q of ['isDeleted=true', 'isDeleted[ne]=false']) {
      const res = await t.request('GET', `/campaign?${q}`);
      assert.deepEqual(titles(res), ['active', 'closed'], q);
    }
    const res = await t.request('GET', '/campaign?$or[0][isDeleted]=true');
    assert.equal(res.status, 400);
  });

  test('supported filters, ranges and sorting work', async () => {
    const list = async (q) => (await t.request('GET', `/campaign?${q}`)).json;
    assert.equal((await list('type=fundraising&category=education')).total, 2);
    assert.equal((await list('type=participation')).total, 0);
    assert.equal((await list('amountNeeded[gte]=1000')).total, 2);
    assert.equal((await list('amountNeeded[gt]=1000')).total, 0);
    const sorted = (await list('sort=-title')).data.campaigns.map(
      (c) => c.title,
    );
    assert.deepEqual(sorted, [...sorted].sort().reverse());
  });

  test('odd parameters never cause a server error', async () => {
    const odd = [
      'page=0',
      'page=-1',
      'page=abc',
      'limit=0',
      'limit=99999',
      'page[x]=1',
      'type[gte]=a',
      'type[x]=a',
      'fields=type',
      'fields=nope',
      'page=1.5',
      'limit=1.5',
      'page=99999999999999999999',
      'amountNeeded=',
      'sort[a]=b',
      'fields=__proto__',
    ];
    for (const query of odd) {
      const res = await t.request('GET', `/campaign?${query}`);
      assert.equal(res.status, 200, `${query} → ${res.status} ${res.text}`);
    }
  });

  test('fields returns only what was asked for', async () => {
    const res = await t.request('GET', '/campaign?fields=title,slug');
    const [campaign] = res.data.campaigns;
    assert.ok(campaign.title && campaign.slug);
    assert.equal(campaign.description, undefined);
  });

  test('never includes an email address', async () => {
    const res = await t.request('GET', '/campaign');
    assert.equal(res.data.campaigns[0].creator.name, 'Creator');
    assert.doesNotMatch(res.text, /@example\.com/);
  });
});

describe('campaign page', () => {
  const open = (state, as) =>
    t.request('GET', `/campaign/${campaigns[state].slug}`, { as });

  test('active and closed campaigns are public', async () => {
    for (const state of ['active', 'closed']) {
      const res = await open(state);
      assert.equal(res.status, 200);
      assert.equal(res.data.campaign.creator.name, 'Creator');
      assert.doesNotMatch(res.text, /@example\.com/);
      assert.doesNotMatch(res.text, SECRETS);
    }
  });

  test('other states are hidden from the public', async () => {
    for (const state of ['pending', 'flagged', 'rejected', 'deleted']) {
      assert.equal((await open(state)).status, 404, state);
      assert.equal((await open(state, stranger)).status, 404, state);
    }
  });

  test('the creator, moderators and admins can open them', async () => {
    for (const state of ['pending', 'flagged', 'rejected']) {
      for (const user of [creator, moderator, admin]) {
        const res = await open(state, user);
        assert.equal(res.status, 200, state);
        assert.doesNotMatch(res.text, SECRETS);
      }
    }
  });

  test('nothing else tells a stranger that a hidden campaign exists', async () => {
    const requests = [
      ['GET', '/campaign/SLUG/participation'],
      ['GET', '/campaign/SLUG/participants'],
      ['GET', '/campaign/SLUG/donations'],
      ['GET', '/campaign/SLUG/payout-details'],
      ['GET', '/goods-donations/campaigns/SLUG'],
      ['POST', '/campaign/SLUG/join'],
      ['DELETE', '/campaign/SLUG/leave'],
      ['PATCH', '/campaign/SLUG', { title: 'A title of someone else' }],
      ['DELETE', '/campaign/SLUG'],
      [
        'POST',
        '/goods-donations/campaigns/SLUG',
        {
          items: [{ item: 'Rice', quantity: 1 }],
          address: 'Nagpur',
          preferredCollectionDate: new Date(Date.now() + 864e5),
        },
      ],
    ];
    for (const type of ['fundraising', 'participation', 'goods-donation']) {
      for (const status of ['pending', 'flagged', 'rejected']) {
        const hidden = await t.makeCampaign(creator, {
          title: `A ${status} ${type} campaign`,
          type,
          status,
        });
        for (const [method, path, body] of requests) {
          const ask = (slug) =>
            t.request(method, path.replace('SLUG', slug), {
              as: stranger,
              body,
            });
          const [found, missing] = [
            await ask(hidden.slug),
            await ask('nothing-here'),
          ];
          assert.equal(found.status, 404, `${status} ${method} ${path}`);
          assert.equal(found.text, missing.text);
        }
      }
    }
  });

  test('a broken or outdated login cookie still shows public pages', async () => {
    const bad = { token: 'not.a.token' };
    assert.equal((await open('active', bad)).status, 200);
    assert.equal((await open('pending', bad)).status, 404);
    const gone = await t.makeUser('admin', { isDeleted: true });
    assert.equal((await open('active', gone)).status, 200);
    assert.equal((await open('pending', gone)).status, 404);
  });
});

describe('creating a campaign', () => {
  const create = (body, as = creator) =>
    t.request('POST', '/campaign', { as, body });

  test('counters, status, owner and history cannot be forged', async () => {
    const res = await create(
      t.campaignBody({
        amountRaised: 999,
        participantCount: 50,
        status: 'active',
        creator: stranger.id,
        slug: 'my-own-slug',
        isDeleted: true,
        moderationHistory: [
          { action: 'approve', from: 'pending', to: 'active' },
        ],
        createdAt: '2000-01-01',
      }),
    );
    assert.equal(res.status, 201);
    const saved = await t.Campaign.findById(res.data.campaign._id).select(
      '+moderationHistory',
    );
    assert.equal(saved.amountRaised, 0);
    assert.equal(saved.participantCount, 0);
    assert.equal(saved.status, 'pending');
    assert.equal(saved.creator.toString(), creator.id);
    assert.equal(saved.slug, 'a-perfectly-valid-title');
    assert.equal(saved.isDeleted, false);
    assert.equal(saved.moderationHistory.length, 0);
    assert.ok(saved.createdAt.getFullYear() > 2000);
    assert.doesNotMatch(res.text, /payoutDetails|creator@testbank/);
  });

  test('received quantities cannot be forged', async () => {
    const res = await create(
      t.campaignBody({
        type: 'goods-donation',
        items: [{ name: 'Rice', needed: 10, received: 9 }],
      }),
    );
    assert.equal(res.status, 201);
    assert.equal(res.data.campaign.items[0].received, 0);
  });

  test('all three types can be created', async () => {
    for (const type of ['fundraising', 'participation', 'goods-donation']) {
      assert.equal((await create(t.campaignBody({ type }))).status, 201, type);
    }
  });

  test('fields of another type are dropped', async () => {
    const res = await create(
      t.campaignBody({
        type: 'participation',
        amountNeeded: 5,
        payoutDetails: BANK,
      }),
    );
    assert.equal(res.status, 201);
    const saved = await t.Campaign.findById(res.data.campaign._id).select(
      '+payoutDetails',
    );
    assert.equal(saved.amountNeeded, undefined);
    assert.equal(saved.payoutDetails, undefined);
  });

  test('invalid campaigns are refused with a 400', async () => {
    const bad = [
      { title: 'short' },
      { type: 'nonsense' },
      { payoutDetails: undefined },
      { type: 'goods-donation', items: [] },
      { type: 'goods-donation', items: 'rice' },
      { type: 'goods-donation', items: [null] },
      { location: undefined },
    ];
    for (const fields of bad) {
      const res = await create(t.campaignBody(fields));
      assert.equal(res.status, 400, JSON.stringify(fields) + res.text);
    }
  });

  test('empty and odd requests are refused with a 400', async () => {
    assert.equal((await create(undefined)).status, 400);
    for (const type of [
      'constructor',
      '__proto__',
      '',
      5,
      {},
      ['fundraising', 'x'],
      null,
    ]) {
      const res = await create(t.campaignBody({ type }));
      const expected = type === null ? 201 : 400;
      assert.equal(res.status, expected, JSON.stringify(type) + res.text);
    }
  });

  test('logging in is required', async () => {
    const res = await t.request('POST', '/campaign', {
      body: t.campaignBody(),
    });
    assert.equal(res.status, 401);
  });
});
