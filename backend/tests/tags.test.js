const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const { isTag, toTag } = require('../utils/tags');

let creator, stranger, moderator;

before(async () => {
  await t.start();
  [creator, stranger, moderator] = await Promise.all([
    t.makeUser(),
    t.makeUser(),
    t.makeUser('moderator'),
  ]);
});
after(t.stop);
beforeEach(() => t.Campaign.deleteMany({}));

const create = (fields) =>
  t.request('POST', '/campaign', {
    as: creator,
    body: t.campaignBody(fields),
  });
const edit = (campaign, body, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });

describe('how a tag is written', () => {
  for (const [typed, tag] of [
    ['School Books', 'school-books'],
    ['#school_books', 'school-books'],
    ['  --Women’s   health!! ', 'womens-health'],
    ["women's health", 'womens-health'],
    ['COVID-19', 'covid-19'],
    ['𝗙𝗿𝗲𝗲 ﬁsh', 'free-fish'],
    ['किताबें और पेन', 'किताबें-और-पेन'],
    ['ab\u200bcd', 'abcd'],
  ]) {
    test(`"${typed}" becomes ${tag}`, () => {
      assert.equal(toTag(typed), tag);
      assert.equal(toTag(tag), tag);
      assert.ok(isTag(tag));
    });
  }

  test('two ways to write the same letters are the same tag', () => {
    assert.equal(toTag('cafe\u0301'), toTag('caf\u00e9'));
    // Also when an invisible character or a quote was between them
    for (const between of ['\u200d', '\u200b', "'"]) {
      const tag = toTag(`\u0915\u0928${between}\u093c`);
      assert.equal(tag, toTag('\u0915\u0929'));
      assert.ok(isTag(tag));
    }
  });

  test('something without letters, too short or too long is not one', () => {
    for (const text of ['', 'a', '2026', '२०२६', '🎉🎉', 'a'.repeat(31)]) {
      assert.equal(isTag(toTag(text)), false, text);
    }
    assert.ok(isTag('a'.repeat(30)));
    for (const text of ['School', 'a b', '-ab', 'a--b', '<b>', 'a.b']) {
      assert.equal(isTag(text), false, text);
    }
  });
});

describe('tags of a campaign', () => {
  test('are stored the one way, without repeats', async () => {
    const res = await create({
      tags: ['School Books', '#school-books', 'Children'],
    });
    assert.equal(res.status, 201, res.text);
    assert.deepEqual(res.data.campaign.tags, ['school-books', 'children']);
  });

  test('can be left out, or be up to five', async () => {
    assert.deepEqual((await create({})).data.campaign.tags, []);
    const tags = ['one', 'two', 'three', 'four', 'five'];
    assert.deepEqual((await create({ tags })).data.campaign.tags, tags);
    const res = await create({ tags: [...tags, 'six'] });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /at most 5 tags/);
    // Five different ones, one of them twice
    assert.equal((await create({ tags: [...tags, 'FIVE'] })).status, 201);
  });

  test('that are no tags are refused with a 400', async () => {
    const campaign = await t.makeCampaign(creator);
    for (const tags of [
      ['x'],
      [''],
      ['12345'],
      ['a'.repeat(31)],
      'books',
      null,
      7,
      {},
      [null],
      [['books']],
      [{ a: 'books' }],
    ]) {
      const label = JSON.stringify(tags);
      for (const res of [
        await create({ tags }),
        await edit(campaign, { tags }),
      ]) {
        assert.equal(res.status, 400, `${label}: ${res.text}`);
        assert.match(res.json.message, /tag/i, label);
      }
    }
    assert.equal(await t.Campaign.countDocuments(), 1);
  });

  test('of a live campaign are reviewed again when they change', async () => {
    const campaign = await t.makeCampaign(creator, { tags: ['books'] });
    const same = await edit(campaign, { tags: [' Books '] });
    assert.equal(same.status, 200, same.text);
    assert.equal(same.data.campaign.status, 'active');

    const res = await edit(campaign, { tags: ['books', 'pens'] });
    assert.equal(res.data.campaign.status, 'pending');
    const saved = await t.Campaign.findById(campaign._id).select(
      '+moderationHistory',
    );
    assert.deepEqual([...saved.moderationHistory[0].changed], ['tags']);
  });

  test('older campaigns without any stay as they are', async () => {
    const campaign = await t.makeCampaign(creator);
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $unset: { tags: 1 } },
    );
    const page = await t.request('GET', `/campaign/${campaign.slug}`);
    assert.deepEqual(page.data.campaign.tags, []);
    const res = await edit(campaign, { tags: [], title: campaign.title });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.campaign.status, 'active');
    assert.equal(
      (await t.request('GET', '/campaign?tags=books')).json.total,
      0,
    );
  });

  test('can only be changed by the creator', async () => {
    const campaign = await t.makeCampaign(creator, { tags: ['books'] });
    const tags = ['pens'];
    assert.equal((await edit(campaign, { tags }, stranger)).status, 403);
    assert.equal((await edit(campaign, { tags }, moderator)).status, 403);
    assert.equal((await edit(campaign, { tags }, null)).status, 401);
    const saved = await t.Campaign.findById(campaign._id);
    assert.deepEqual([...saved.tags], ['books']);
  });
});

describe('finding campaigns by a tag', () => {
  const titles = (res) => res.data.campaigns.map(({ title }) => title).sort();

  beforeEach(async () => {
    const make = (title, tags, fields) =>
      t.makeCampaign(creator, { title, tags, ...fields });
    await make('Books and pens', ['books', 'pens']);
    await make('Only the books', ['books'], { category: 'other' });
    await make('Without any tags', []);
    await make('Closed with books', ['books'], { status: 'closed' });
    for (const status of ['pending', 'flagged', 'rejected']) {
      await make(`Books that are ${status}`, ['books', 'hidden'], { status });
    }
    await make('Books that are deleted', ['books', 'hidden'], {
      isDeleted: true,
    });
  });

  test('in the public list, together with other filters', async () => {
    const list = (query) => t.request('GET', `/campaign?${query}`);
    const books = await list('tags=books');
    assert.deepEqual(titles(books), [
      'Books and pens',
      'Closed with books',
      'Only the books',
    ]);
    assert.equal(books.json.total, 3);
    assert.deepEqual(titles(await list('tags=pens')), ['Books and pens']);
    assert.deepEqual(titles(await list('tags=books&category=other')), [
      'Only the books',
    ]);
    for (const query of ['tags=hidden', 'tags=book', 'tags=books,pens']) {
      assert.deepEqual(titles(await list(query)), [], query);
    }
    // Every campaign in the answer says which tags it has
    assert.ok(books.data.campaigns.every(({ tags }) => tags.includes('books')));
  });

  test('near a place', async () => {
    const near = (tags) =>
      t.request('POST', '/campaign/nearby', {
        body: { lng: 79.0882, lat: 21.1458, tags },
      });
    const books = await near('books');
    assert.deepEqual(titles(books), ['Books and pens', 'Only the books']);
    assert.equal(books.json.total, 2);
    assert.deepEqual(titles(await near('hidden')), []);
    assert.equal((await near('')).json.total, 3);
  });

  test('in the list of a moderator', async () => {
    const res = await t.request('GET', '/admin/campaigns/pending?tags=hidden', {
      as: moderator,
    });
    assert.deepEqual(titles(res), ['Books that are pending']);
    assert.deepEqual(res.data.campaigns[0].tags, ['books', 'hidden']);
  });

  test('a filter that is not a word finds nothing it should not', async () => {
    const all = (await t.request('GET', '/campaign')).json.total;
    const odd = await t.request('GET', '/campaign?tags[x]=books');
    assert.equal(odd.json.total, all);
    for (const query of ['tags[$ne]=books', 'tags=a&tags=b']) {
      const res = await t.request('GET', `/campaign?${query}`);
      assert.equal(res.status, 400, query);
    }
  });
});

describe('GET /campaign/tags', () => {
  const list = async (as) =>
    (await t.request('GET', '/campaign/tags', { as })).data.tags;

  test('counts the public campaigns, the most used first', async () => {
    assert.deepEqual(await list(), []);
    await t.makeCampaign(creator, { tags: ['pens', 'books'] });
    await t.makeCampaign(creator, { tags: ['books'], status: 'closed' });
    await t.makeCampaign(creator, { tags: ['apples'] });
    await t.makeCampaign(creator, { tags: [] });
    await t.makeCampaign(creator, { tags: ['secret'], status: 'pending' });
    await t.makeCampaign(creator, { tags: ['secret'], isDeleted: true });

    const expected = [
      { tag: 'books', campaigns: 2 },
      { tag: 'apples', campaigns: 1 },
      { tag: 'pens', campaigns: 1 },
    ];
    assert.deepEqual(await list(), expected);
    assert.deepEqual(await list(creator), expected);
    assert.deepEqual(await list(moderator), expected);
  });

  test('has at most 50', async () => {
    for (let i = 0; i < 11; i++) {
      const tags = Array.from({ length: 5 }, (_, n) => `tag-${i}-${n}`);
      await t.makeCampaign(creator, { tags });
    }
    assert.equal((await list()).length, 50);
  });

  test('is not taken for a campaign, and no campaign takes its address', async () => {
    const res = await create({ title: 'Tags!!!!!!!' });
    assert.equal(res.data.campaign.slug, 'tags-2');
  });
});
