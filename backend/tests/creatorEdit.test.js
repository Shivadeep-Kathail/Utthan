const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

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

const edit = (campaign, body, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });
const reload = (campaign) =>
  t.Campaign.findById(campaign._id).select('+moderationHistory +payoutDetails');

/** Less than 10 km from where t.makeCampaign puts them, see moveLimit.test.js */
const NEARBY = [79.07, 21.09];

const KEY_CHANGES = {
  title: 'A completely different title',
  description: 'A completely different description. '.repeat(3),
  category: 'medical',
  coverImage: 'https://example.com/other.png',
  images: ['https://example.com/gallery.png'],
};

describe('editing a live campaign', () => {
  for (const [field, value] of Object.entries(KEY_CHANGES)) {
    test(`changing the ${field} sends it back for review`, async () => {
      const campaign = await t.makeCampaign(creator);
      const res = await edit(campaign, { [field]: value });
      assert.equal(res.status, 200);
      assert.equal(res.data.campaign.status, 'pending');
      const saved = await reload(campaign);
      assert.equal(saved.status, 'pending');
      assert.deepEqual(
        saved.moderationHistory.map((h) => [h.action, h.from, h.to]),
        [['edit', 'active', 'pending']],
      );
      assert.deepEqual([...saved.moderationHistory[0].changed], [field]);
      const page = await t.request('GET', `/campaign/${campaign.slug}`);
      assert.equal(page.status, 404);
    });
  }

  test('saving the form without changes keeps it live', async () => {
    const campaign = await t.makeCampaign(creator);
    const { title, description, category, coverImage, location } =
      campaign.toObject();
    const res = await edit(campaign, {
      description,
      category,
      coverImage,
      title: `  ${title} `,
      location: {
        type: 'Point',
        coordinates: location.coordinates,
        address: location.address,
      },
      payoutDetails: t.UPI,
    });
    assert.equal(res.status, 200, res.text);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'active');
    assert.equal(saved.moderationHistory.length, 0);
  });

  test('text with special characters is not mistaken for a change', async () => {
    const created = await t.request('POST', '/campaign', {
      as: creator,
      body: t.campaignBody({
        title: 'Food <3 & "books" for $5',
        description:
          "Line one\n\n<b>It's</b> 5 > 3 & 100% {real} \u20b9 \ud83c\udf31 ".repeat(
            3,
          ),
      }),
    });
    assert.equal(created.status, 201, created.text);
    const { slug, _id, title, description, category, coverImage } =
      created.data.campaign;
    await t.Campaign.updateOne({ _id }, { status: 'active' });
    const res = await edit(
      { slug },
      { title, description, category, coverImage, payoutDetails: t.UPI },
    );
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.campaign.status, 'active');
    assert.equal(res.data.campaign.description, description);
  });

  test('payout details and location can change without a review', async () => {
    const campaign = await t.makeCampaign(creator);
    const res = await edit(campaign, {
      payoutDetails: { method: 'upi', upiId: 'other@testbank' },
      location: { type: 'Point', coordinates: NEARBY, address: 'Wardha Road' },
    });
    assert.equal(res.status, 200);
    assert.doesNotMatch(res.text, /payoutDetails|testbank|moderationHistory/);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'active');
    assert.equal(saved.payoutDetails.upiId, 'other@testbank');
    assert.equal(saved.location.address, 'Wardha Road');
    assert.deepEqual([...saved.location.coordinates], NEARBY);
  });

  test('moderators can see who changed the payout details or location', async () => {
    const campaign = await t.makeCampaign(creator);
    await edit(campaign, {
      payoutDetails: { method: 'upi', upiId: 'other@testbank' },
      location: { coordinates: NEARBY, address: 'Wardha Road' },
    });
    const res = await t.request('GET', `/admin/campaigns/${campaign._id}`, {
      as: moderator,
    });
    const history = res.data.campaign.moderationHistory;
    assert.deepEqual(
      history.map((h) => [h.action, h.from, h.to, h.by.name]),
      [['edit', 'active', 'active', creator.name]],
    );
    assert.deepEqual(history[0].changed.toSorted(), [
      'location',
      'payoutDetails',
    ]);
    // Which details changed, but not what they are
    assert.doesNotMatch(res.text, /testbank/);
  });

  test('money and participants are kept while it is reviewed again', async () => {
    const campaign = await t.makeCampaign(creator, { amountRaised: 400 });
    await edit(campaign, { title: KEY_CHANGES.title });
    const saved = await reload(campaign);
    assert.equal(saved.amountRaised, 400);
    assert.equal(saved.slug, campaign.slug);
  });

  test('protected fields are ignored', async () => {
    const campaign = await t.makeCampaign(creator);
    const res = await edit(campaign, {
      status: 'closed',
      amountRaised: 5,
      amountNeeded: 1,
      isDeleted: true,
      creator: stranger.id,
      type: 'participation',
    });
    assert.equal(res.status, 422);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'active');
    assert.equal(saved.amountNeeded, 1000);
  });

  test('an edit without any fields is refused', async () => {
    const campaign = await t.makeCampaign(creator);
    assert.equal((await edit(campaign, undefined)).status, 422);
    assert.equal((await edit(campaign, {})).status, 422);
  });

  test('an invalid edit changes nothing', async () => {
    const campaign = await t.makeCampaign(creator);
    for (const body of [
      { title: 'short' },
      { title: null },
      { category: 'nonsense' },
      { images: { a: 1 } },
      { location: null },
      { location: 'here' },
      { payoutDetails: null },
      { payoutDetails: { method: 'upi', upiId: 'bad' } },
    ]) {
      const res = await edit(campaign, body);
      assert.equal(res.status, 400, JSON.stringify(body) + res.text);
    }
    const saved = await reload(campaign);
    assert.equal(saved.status, 'active');
    assert.equal(saved.title, campaign.title);
    assert.equal(saved.payoutDetails.upiId, t.UPI.upiId);
  });
});

describe('editing in other states', () => {
  test('pending stays pending', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    assert.equal((await edit(campaign, KEY_CHANGES)).status, 200);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'pending');
    assert.equal(saved.title, KEY_CHANGES.title);
    assert.equal(saved.moderationHistory.length, 0);
  });

  test('editing a rejected campaign resubmits it', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'rejected' });
    const res = await edit(campaign, { title: KEY_CHANGES.title });
    assert.equal(res.status, 200);
    const saved = await reload(campaign);
    assert.equal(saved.status, 'pending');
    assert.deepEqual(
      saved.moderationHistory.map((h) => [h.action, h.from, h.to]),
      [['resubmit', 'rejected', 'pending']],
    );
  });

  for (const status of ['flagged', 'closed']) {
    test(`${status}: of these, only payout details can change`, async () => {
      const campaign = await t.makeCampaign(creator, { status });
      for (const [field, value] of Object.entries(KEY_CHANGES)) {
        assert.equal(
          (await edit(campaign, { [field]: value })).status,
          409,
          field,
        );
      }
      const res = await edit(campaign, {
        payoutDetails: { method: 'upi', upiId: 'other@testbank' },
      });
      assert.equal(res.status, 200);
      const saved = await reload(campaign);
      assert.equal(saved.status, status);
      assert.equal(saved.title, campaign.title);
      assert.equal(saved.payoutDetails.upiId, 'other@testbank');
      assert.deepEqual(
        saved.moderationHistory.map((h) => [h.action, h.from, h.to]),
        [['edit', status, status]],
      );
    });
  }

  const BANK = {
    method: 'bank',
    accountHolderName: 'Asha Rao',
    accountNumber: '123456789012',
    ifsc: 'HDFC0001234',
  };
  for (const [name, payoutDetails, sent] of [
    ['UPI', t.UPI, { ...t.UPI, accountHolderName: '', ifsc: '' }],
    ['bank', BANK, { ...BANK, ifsc: ' hdfc0001234 ', upiId: 'old@testbank' }],
  ]) {
    test(`saving unchanged ${name} details is not an edit`, async () => {
      const campaign = await t.makeCampaign(creator, {
        status: 'pending',
        payoutDetails,
      });
      const body = { title: campaign.title, payoutDetails: sent };
      for (const as of [creator, admin]) {
        const res = await edit(campaign, body, as);
        assert.equal(res.status, 200, res.text);
      }
      assert.equal((await reload(campaign)).moderationHistory.length, 0);
      // The moderator who has it open can still approve it
      const res = await t.request(
        'PATCH',
        `/admin/campaigns/${campaign._id}/approve`,
        { as: moderator, body: { reviewedAt: campaign.updatedAt } },
      );
      assert.equal(res.status, 200, res.text);
    });
  }

  test('older payout details that are no longer valid do not block other changes', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $set: { payoutDetails: { method: 'upi', upiId: 'not valid' } } },
    );
    const res = await edit(campaign, { title: KEY_CHANGES.title });
    assert.equal(res.status, 200, res.text);
  });

  test('older campaigns without payout details can be edited', async () => {
    const campaign = await t.makeCampaign(creator, { status: 'pending' });
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $unset: { payoutDetails: 1, moderationHistory: 1 } },
    );
    assert.equal(
      (await edit(campaign, { title: KEY_CHANGES.title })).status,
      200,
    );
  });
});

describe('who may edit', () => {
  test('strangers and moderators cannot; admins can without a new review', async () => {
    const campaign = await t.makeCampaign(creator);
    const body = { title: KEY_CHANGES.title };
    assert.equal(
      (await t.request('PATCH', `/campaign/${campaign.slug}`, { body })).status,
      401,
    );
    assert.equal((await edit(campaign, body, stranger)).status, 403);
    assert.equal((await edit(campaign, body, moderator)).status, 403);
    assert.equal((await edit(campaign, body, admin)).status, 200);
    const saved = await reload(campaign);
    assert.equal(saved.title, body.title);
    assert.equal(saved.status, 'active');
    assert.equal(saved.moderationHistory[0].by.toString(), admin.id);
  });
});

describe('my campaigns', () => {
  test('says whether payout details exist, without revealing them', async () => {
    const owner = await t.makeUser();
    const withDetails = await t.makeCampaign(owner);
    const without = await t.makeCampaign(owner);
    await t.Campaign.collection.updateOne(
      { _id: without._id },
      { $unset: { payoutDetails: 1 } },
    );
    await t.makeCampaign(owner, { type: 'participation' });
    const res = await t.request('GET', '/campaign/my-campaigns', { as: owner });
    const flag = (id) =>
      res.data.campaigns.find((c) => c._id === id)?.hasPayoutDetails;
    assert.equal(res.json.results, 3);
    assert.equal(flag(withDetails._id.toString()), true);
    assert.equal(flag(without._id.toString()), false);
    assert.doesNotMatch(res.text, /"payoutDetails"|testbank/);
  });
});

describe('rate limit', () => {
  test('comes from RATE_LIMIT_MAX', async () => {
    const res = await t.request('GET', '/campaign');
    assert.equal(res.headers.get('x-ratelimit-limit'), '100000');
  });
});
