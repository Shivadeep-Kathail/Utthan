const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const t = require('./helpers');

let user, admin;

before(async () => {
  await t.start();
  [user, admin] = await Promise.all([t.makeUser(), t.makeUser('admin')]);
});
after(t.stop);

const TEXT = 'Food & shelter <3 for $500, "today"';
const PARAGRAPHS =
  `First paragraph, with <b>tags</b>.\n\nSecond paragraph costs $20. ${'More. '.repeat(5)}`.trim();

describe('text is stored exactly as it was typed', () => {
  test('through creating, editing and saving again', async () => {
    const created = await t.request('POST', '/campaign', {
      as: user,
      body: t.campaignBody({ title: TEXT, description: PARAGRAPHS }),
    });
    assert.equal(created.status, 201);
    let { campaign } = created.data;

    for (let round = 0; round < 3; round++) {
      assert.equal(campaign.title, TEXT);
      assert.equal(campaign.description, PARAGRAPHS);
      const res = await t.request('PATCH', `/campaign/${campaign.slug}`, {
        as: user,
        body: { title: campaign.title, description: campaign.description },
      });
      assert.equal(res.status, 200);
      campaign = res.data.campaign;
    }
  });

  test('saving a live campaign without changes keeps it live', async () => {
    const campaign = await t.makeCampaign(user, {
      title: TEXT,
      description: PARAGRAPHS,
    });
    const res = await t.request('PATCH', `/campaign/${campaign.slug}`, {
      as: user,
      body: { title: TEXT, description: PARAGRAPHS },
    });
    assert.equal(res.data.campaign.status, 'active');
  });

  test('in names, moderation reasons and pledges', async () => {
    const renamed = await t.request('PATCH', '/users/updateMe', {
      as: user,
      body: { name: 'A <3 $ B' },
    });
    assert.equal(renamed.data.user.name, 'A <3 $ B');

    const campaign = await t.makeCampaign(user, {
      type: 'goods-donation',
      items: [{ name: 'Rice <5kg $', needed: 10 }],
    });
    const pledge = await t.request(
      'POST',
      `/goods-donations/campaigns/${campaign.slug}`,
      {
        as: admin,
        body: {
          address: 'Flat <2>, $ Street',
          preferredCollectionDate: new Date(Date.now() + 864e5 * 3),
          items: [{ item: 'Rice <5kg $', quantity: 2 }],
        },
      },
    );
    assert.equal(pledge.status, 201, pledge.text);
    assert.match(pledge.text, /Flat <2>, \$ Street/);

    const reason = 'Costs < $500, please explain.';
    await t.request('PATCH', `/admin/campaigns/${campaign._id}/flag`, {
      as: admin,
      body: { reason },
    });
    const saved = await t.Campaign.findById(campaign._id).select(
      '+moderationHistory',
    );
    assert.equal(saved.moderationHistory.at(-1).reason, reason);
  });
});

describe('text that is too long', () => {
  const NAME = 'n'.repeat(100);
  const ADDRESS = 'a'.repeat(500);
  const at = (address) => ({
    location: { type: 'Point', coordinates: [79, 21], address },
  });
  const inOneDay = new Date(Date.now() + 864e5).toISOString();

  const expectTooLong = (res) => {
    assert.equal(res.status, 400, res.text);
    assert.match(res.json.message, /at most (100|500) characters/);
  };

  test('is refused in names and addresses, up to the limit it is not', async () => {
    const user = await t.makeUser();
    const donor = await t.makeUser();
    const create = (fields) =>
      t.request('POST', '/campaign', {
        as: user,
        body: t.campaignBody(fields),
      });
    const goods = (name) => ({
      type: 'goods-donation',
      items: [{ name, needed: 5 }],
    });
    const bank = (accountHolderName) => ({
      payoutDetails: {
        method: 'bank',
        accountHolderName,
        accountNumber: '123456789',
        ifsc: 'HDFC0001234',
      },
    });
    const rename = (name) =>
      t.request('PATCH', '/users/updateMe', { as: user, body: { name } });

    assert.equal((await rename(NAME)).status, 200);
    expectTooLong(await rename(`${NAME}n`));
    for (const [fits, tooLong] of [
      [at(ADDRESS), at(`${ADDRESS}a`)],
      [goods(NAME), goods(`${NAME}n`)],
      [bank(NAME), bank(`${NAME}n`)],
    ]) {
      const res = await create(fits);
      assert.equal(res.status, 201, res.text);
      expectTooLong(await create(tooLong));
    }

    const campaign = await t.makeCampaign(user, goods('Rice'));
    const pledge = (address) => ({
      as: donor,
      body: {
        items: [{ item: 'Rice', quantity: 1 }],
        address,
        preferredCollectionDate: inOneDay,
      },
    });
    const path = `/goods-donations/campaigns/${campaign.slug}`;
    expectTooLong(await t.request('POST', path, pledge(`${ADDRESS}a`)));
    const res = await t.request('POST', path, pledge(ADDRESS));
    assert.equal(res.status, 201, res.text);
  });

  test('from before these limits does not stop other changes', async () => {
    const user = await t.makeUser('user', { name: `${NAME}${NAME}` });
    const phone = await t.request('PATCH', '/users/updateMe', {
      as: user,
      body: { name: `${NAME}${NAME}`, phone: 9876543210 },
    });
    assert.equal(phone.status, 200, phone.text);

    const campaign = await t.makeCampaign(user, { status: 'pending' });
    const long = at(`${ADDRESS}${ADDRESS}`);
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      { $set: long },
    );
    const edited = await t.request('PATCH', `/campaign/${campaign.slug}`, {
      as: user,
      body: { title: 'Another title for this', ...long },
    });
    assert.equal(edited.status, 200, edited.text);
  });
});

describe('passwords with characters that used to be changed', () => {
  test('a new account can log in, and only with the exact password', async () => {
    const password = 'pa$$<word>1';
    const account = await t.signUp('Dollar', {
      password,
      passwordConfirm: password,
    });
    assert.equal((await t.login(account.email, password)).status, 200);
    assert.equal((await t.login(account.email, 'pa<word>1')).status, 401);
    const saved = await t.User.findById(account.id).select('+password');
    assert.equal(await bcrypt.compare(password, saved.password), true);
  });

  test('an older account can still log in with its password', async () => {
    // How "pa$$<word>1" was stored until now
    const old = await t.makeUser('user', {
      password: await bcrypt.hash('pa&lt;word&gt;1', 4),
    });
    assert.equal((await t.login(old.email, 'pa$$<word>1')).status, 200);
    assert.equal((await t.login(old.email, 'pa$$<word>2')).status, 401);
    assert.equal((await t.login(old.email, 'word')).status, 401);
  });
});

describe('requests that cannot be read', () => {
  const post = (raw, headers = {}) =>
    t.request('POST', '/users/login', {
      raw,
      headers: { 'Content-Type': 'application/json', ...headers },
    });

  test('broken JSON is a 400 that says so', async () => {
    for (const raw of ['{"email":', '{email:1}', 'null', '"text"', '[1,2']) {
      const res = await post(raw);
      assert.equal(res.status, 400, raw);
      assert.match(res.json.message, /not valid JSON/);
      assert.equal(res.json.stack, undefined);
    }
  });

  test('a list instead of an object is a 400', async () => {
    assert.equal((await post('[]')).status, 400);
    assert.equal((await post('[{"email":"a@b.co"}]')).status, 400);
  });

  test('lists and objects inside each other without end are a 400', async () => {
    for (const depth of [20, 1200, 4500]) {
      for (const [open, close] of [
        ['[', ']'],
        ['{"a":', '}'],
      ]) {
        const inner = `${open.repeat(depth)}1${close.repeat(depth)}`;
        const raw = `{"email":${inner}}`;
        if (raw.length > 10000) continue; // refused for its size
        const res = await post(raw);
        assert.equal(res.status, 400, `${depth} × ${open}`);
        assert.match(res.json.message, /inside each other/);
      }
    }
  });

  test('a cookie full of lists is not a login', async () => {
    const Cookie = `jwt=j:${'['.repeat(6000)}1${']'.repeat(6000)}`;
    const send = (...args) => t.request(...args, { headers: { Cookie } });
    assert.equal((await send('POST', '/users/logout')).status, 200);
    assert.equal((await send('GET', '/users/me')).status, 401);
  });

  test('a body that is too large is a 413', async () => {
    const res = await post(JSON.stringify({ email: 'x'.repeat(20000) }));
    assert.equal(res.status, 413);
    assert.match(res.json.message, /too large/);
  });

  test('an unknown encoding is a 415', async () => {
    assert.equal((await post('{}', { 'Content-Encoding': 'x' })).status, 415);
    assert.equal(
      (await post('{}', { 'Content-Type': 'application/json; charset=x' }))
        .status,
      415,
    );
  });

  test('a broken address is a 400', async () => {
    assert.equal((await t.request('GET', '/campaign/%E0%A4%A')).status, 400);
  });

  test('a repeated parameter is a 400 that names it', async () => {
    for (const [query, name] of [
      ['type=fundraising&type=participation', 'type'],
      ['sort=title&sort=-title', 'sort'],
      ['page[]=1', 'page'],
      ['amountNeeded[gte]=1&amountNeeded[gte]=2', 'amountNeeded'],
    ]) {
      const res = await t.request('GET', `/campaign?${query}`);
      assert.equal(res.status, 400, query);
      assert.match(res.json.message, new RegExp(name));
    }
    assert.equal(
      (
        await t.request(
          'GET',
          '/campaign?amountNeeded[gte]=1&amountNeeded[lte]=9',
        )
      ).status,
      200,
    );
  });

  test('database operators are refused', async () => {
    for (const body of [
      { email: { $gt: '' }, password: 'Password123' },
      { email: 'a@b.co', password: { $ne: null } },
      { deep: [{ list: [{ $where: '1' }] }] },
    ]) {
      const res = await t.request('POST', '/users/login', { body });
      assert.equal(res.status, 400);
    }
    const res = await t.request('GET', '/campaign?type[$ne]=x');
    assert.equal(res.status, 400);
  });
});

describe('everything that is wrong is said at once', () => {
  const signUp = (body) => t.request('POST', '/users/signup', { body });

  // Some of our messages end with a full stop, and others don't
  test('each in a sentence with one full stop', async () => {
    const res = await signUp({});
    assert.equal(res.status, 400);
    assert.equal(
      res.json.message,
      'Invalid input data, Please enter your name. Please enter your email address. Please enter your password. Please confirm your password.',
    );
  });

  test('also when it is only one', async () => {
    const account = {
      name: 'Asha',
      email: 'asha@example.com',
      password: t.PASSWORD,
      passwordConfirm: t.PASSWORD,
    };
    for (const [wrong, message] of [
      [{ name: '' }, 'Please enter your name.'],
      [{ email: 'asha' }, 'Please provide a valid email address.'],
    ]) {
      const res = await signUp({ ...account, ...wrong });
      assert.equal(res.status, 400);
      assert.equal(res.json.message, `Invalid input data, ${message}`);
    }
  });
});

describe('unknown addresses', () => {
  test('answer in JSON, inside and outside the API', async () => {
    for (const path of ['/nothing', '/api/nothing', '/api', '/favicon.ico']) {
      const res = await t.open(path);
      assert.equal(res.status, 404, path);
      const body = await res.json();
      assert.equal(body.status, 'fail');
      assert.match(body.message, /Cannot find/);
    }
  });

  test('do the same in development', async () => {
    process.env.NODE_ENV = 'development';
    try {
      const res = await t.open('/nothing');
      assert.equal(res.status, 404);
      assert.match((await res.json()).message, /Cannot find/);
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});
