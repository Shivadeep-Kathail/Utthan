const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

let user;

before(async () => {
  await t.start();
  user = await t.makeUser();
});
after(t.stop);

const create = async (title) => {
  const res = await t.request('POST', '/campaign', {
    as: user,
    body: t.campaignBody({ title }),
  });
  assert.equal(res.status, 201, res.text);
  return res.data.campaign;
};
const view = (slug) => t.request('GET', `/campaign/${slug}`, { as: user });

test('a normal title becomes a readable address', async () => {
  assert.equal((await create('Books for Rampur')).slug, 'books-for-rampur');
  assert.equal((await create('Books for Rampur')).slug, 'books-for-rampur-2');
});

test('the address stays the same when the campaign is edited', async () => {
  const { slug } = await create('Wells for dry villages');
  for (const body of [
    { title: 'Wells for all dry villages' },
    { title: 'Water for everyone in the district' },
    { description: 'Another description that is long enough. '.repeat(2) },
  ]) {
    const edited = await t.request('PATCH', `/campaign/${slug}`, {
      as: user,
      body,
    });
    assert.equal(edited.data.campaign.slug, slug);
  }
  assert.equal(
    (await view(slug)).data.campaign.title,
    'Water for everyone in the district',
  );
});

test('titles in other scripts can be opened, edited and shared', async () => {
  const slugs = new Set();
  for (const title of [
    'गरीब बच्चों की मदद करें',
    'गरीब बच्चों की मदद करें',
    'ਬੱਚਿਆਂ ਦੀ ਮਦਦ ਕਰੋ',
    '!!!!!!!!!!!!',
    'बच्चों के लिए 5',
  ]) {
    const { slug } = await create(title);
    assert.match(slug, /^campaign-[a-z0-9]{8}$/);
    slugs.add(slug);
    assert.equal((await view(slug)).data.campaign.title, title);
    const edited = await t.request('PATCH', `/campaign/${slug}`, {
      as: user,
      body: { title: `${title} आज` },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.campaign.slug, slug);
  }
  assert.equal(slugs.size, 5);
});

test('a title can never take the address of another page', async () => {
  for (const title of ['My campaigns', 'My participations', 'Nearby !!!']) {
    const { slug } = await create(title);
    assert.match(slug, /-2$/);
    assert.equal((await view(slug)).data.campaign.title, title);
  }
});

test('campaigns created at the same moment all get their own address', async () => {
  const created = await Promise.all(
    Array.from({ length: 8 }, () => create('Winter clothes drive')),
  );
  assert.equal(new Set(created.map((c) => c.slug)).size, 8);
});

test('other errors while creating are still reported', async () => {
  const res = await t.request('POST', '/campaign', {
    as: user,
    body: t.campaignBody({ title: 'short' }),
  });
  assert.equal(res.status, 400);
});
