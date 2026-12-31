const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const express = require('express');
const t = require('./helpers');
const globalErrorHandler = require('../controllers/errorController');
const requestLog = require('../middleware/requestLog');
const imageStorage = require('../services/imageStorage');
const passwordReset = require('../services/passwordReset');

// Its type is read from the first bytes
const PHOTO = Buffer.from('\x89PNG\r\n\x1a\n and more', 'latin1');

let creator, admin, campaign;
before(async () => {
  await t.start();
  [creator, admin] = await Promise.all([t.makeUser(), t.makeUser('admin')]);
  campaign = await t.makeCampaign(creator);
});
after(() => t.stop());

const until = async (find, what) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const found = find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Waited too long for ${what}`);
};
const idOf = (res) => res.headers.get('x-request-id');
/** The line is written when the answer has been sent, a moment later. */
const lineOf = (res) =>
  until(
    () => t.logLines.find((line) => line.includes(idOf(res))),
    `the line of ${res.url ?? 'a request'}`,
  );

/** Collect all that is written, whoever does it. */
const collect = (context) => {
  const written = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    context.mock.method(console, name, (...parts) => {
      written.push(parts.map(String).join(' '));
    });
  }
  const from = t.logLines.length;
  return () => [...written, ...t.logLines.slice(from)];
};

describe('one line for each request', () => {
  test('with the pattern of its route, also when it is refused before', async () => {
    const { slug, _id } = campaign;
    const REQUESTS = [
      ['GET', '/campaign', 'GET /api/campaign 200'],
      ['GET', '/campaign?page=2&tags=x', 'GET /api/campaign 200'],
      ['GET', `/campaign/${slug}`, 'GET /api/campaign/:slug 200'],
      ['GET', `/campaign/${slug}/`, 'GET /api/campaign/:slug 200'],
      ['HEAD', `/campaign/${slug}`, 'HEAD /api/campaign/:slug 200', null, true],
      ['GET', '/campaign/nobody', 'GET /api/campaign/:slug 404'],
      ['GET', `/campaign/${slug}/pass`, 'GET /api/campaign/:slug/pass 401'],
      // Refused by its router, before it gets to the route
      ['GET', '/users/me', 'GET /api/users/me 401'],
      ['GET', `/admin/users/${_id}`, 'GET /api/admin/users/:id 401'],
      ['GET', '/admin/users?search=asha', 'GET /api/admin/users 200', admin],
      // Never the address, because nobody knows what is in it
      ['GET', '/secret/9876543210', 'GET unknown 404'],
      ['DELETE', '/stats', 'DELETE unknown 404'],
      ['GET', '/campaign/%E0%A4%A', 'GET unknown 400'],
    ];
    for (const [method, path, expected, as] of REQUESTS) {
      const line = await lineOf(await t.request(method, path, { as }));
      const id = '[0-9a-f]{12}';
      assert.match(
        line,
        new RegExp(`^\\d\\d:\\d\\d:\\d\\d {2}${id} {2}[^,]+, \\d+ ms$`),
      );
      assert.ok(line.includes(`  ${expected}, `), `${path}: ${line}`);
    }

    // Before anything has looked at it
    const broken = await t.request('POST', '/users/login', {
      raw: '{',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.match(await lineOf(broken), / POST \/api\/users\/login 400,/);
  });

  test('but not for the hosting service, files and what the browser asks', async () => {
    const from = t.logLines.length;
    const answers = [
      await t.request('GET', '/health'),
      await t.request('GET', '/health/address'),
      await t.request('OPTIONS', '/campaign'),
      await t.open('/uploads/none.png'),
      await t.open('/assets/index-abc.js'),
    ];
    assert.ok(answers.every((res) => /^[0-9a-f]{12}$/.test(idOf(res))));
    // Written after those, if they had a line
    await lineOf(await t.request('GET', '/stats'));
    assert.equal(t.logLines.length, from + 1);
  });

  test('also when the visitor leaves before the end', async () => {
    let answer;
    t.addressSearch.respond = () =>
      new Promise((resolve) => {
        answer = () => resolve(t.addressSearch.find());
      });
    const leaving = new AbortController();
    const from = t.logLines.length;
    const search = t.open('/api/places/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"text":"Nagpur"}',
      signal: leaving.signal,
    });
    await until(() => answer, 'the search');
    leaving.abort();
    await assert.rejects(search);
    const line = await until(() => t.logLines[from], 'the line');
    assert.match(line, / POST \/api\/places\/search cut off,/);
    answer();
    t.addressSearch.respond = t.addressSearch.find;
  });
});

describe('the ID', () => {
  test('is made by us, and different each time', async () => {
    const headers = { 'X-Request-Id': 'made-up-by-somebody' };
    const ids = [];
    for (let i = 0; i < 3; i += 1) {
      ids.push(idOf(await t.request('GET', '/stats', { headers })));
    }
    assert.equal(new Set(ids).size, 3);
    assert.ok(ids.every((id) => /^[0-9a-f]{12}$/.test(id)));
  });

  test('is in every line about an error of that request', async (context) => {
    const written = collect(context);
    const down = () => {
      throw new Error('it is down');
    };
    context.mock.method(imageStorage, 'save', down);
    const upload = await t.upload(creator, PHOTO);
    assert.equal(upload.status, 500);
    assert.equal(upload.json.message, 'Something went wrong!');

    // After waiting for the body and the database
    context.mock.method(t.Campaign, 'create', down);
    const create = await t.request('POST', '/campaign', {
      as: creator,
      body: t.campaignBody(),
    });
    assert.equal(create.status, 500);

    // What goes on after the answer still belongs to it
    const { deliver } = t.mail;
    context.after(() => {
      t.mail.deliver = deliver;
    });
    t.mail.deliver = async () => down();
    const { email } = await t.signUp('Later');
    const forgot = await t.request('POST', '/users/forgotPassword', {
      body: { email },
    });

    for (const [res, text] of [
      [upload, 'Unexpected error'],
      [create, 'Unexpected error'],
      [forgot, 'A password reset email failed'],
    ]) {
      const line = `${text} (request ${idOf(res)}): Error: it is down\n`;
      await until(() => written().some((one) => one.startsWith(line)), line);
    }
  });

  // Express would write the whole error into the log by itself
  test('also when a part of the answer is sent already', async (context) => {
    const written = collect(context);
    const app = express();
    app.use(requestLog);
    app.get('/api/half', (req, res, next) => {
      res.write('half', () => next(new Error('for asha@example.com')));
    });
    app.use(globalErrorHandler);
    const server = http.createServer(app).listen(0, '127.0.0.1');
    context.after(() => server.close());
    await once(server, 'listening');
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/api/half`,
    );
    await assert.rejects(res.text());
    assert.match(await lineOf(res), / GET \/api\/half cut off,/);
    const errors = written().filter((line) => line.includes('Error'));
    assert.equal(errors.length, 1);
    assert.match(
      errors[0],
      /^Unexpected error \(request \w+\): Error: for \[email\]\n/,
    );
  });
});

/**
 * Send something private through the whole app, in every way that people do and
 * in some that they don't, and look at all that was written.
 */
test('nothing private is ever in the log', async (context) => {
  const written = collect(context);
  const PRIVATE = {
    name: 'Nandini',
    email: 'nandini.private@example.com',
    phone: '9812345670',
    street: 'Secret Street',
    lng: 79.0882,
    lat: 21.1458,
  };
  const { name, email, phone, street, lng, lat } = PRIVATE;
  const person = await t.signUp(name, { email });
  const code = passwordReset.makeCode();
  const secrets = [
    ...[
      name,
      email,
      encodeURIComponent(email),
      phone,
      street,
      '79.08',
      '21.14',
    ],
    ...[code, person.id, person.token, t.PASSWORD, campaign.slug],
    ...['127.0.0.1', '::1', 'frontend.test'],
  ];

  const send = (method, path, body, as) =>
    t.request(method, path, { as, body });
  const statuses = [];
  const sendAll = async () => {
    const answers = [
      await send('POST', '/users/login', { email, password: 'wrong' }),
      await send('POST', '/users/login', { email, password: t.PASSWORD }),
      await send('POST', '/users/forgotPassword', { email }),
      await send('PATCH', '/users/resetPassword', {
        code,
        password: t.PASSWORD,
        passwordConfirm: t.PASSWORD,
      }),
      await send('PATCH', '/users/updateMe', { name, phone }, person),
      await send('POST', '/places/search', { text: `${street}, ${phone}` }),
      await send('POST', '/campaign/nearby', { lng, lat }),
      await send('POST', '/offers/matches', { lng, lat, money: true }),
      await send('POST', '/offers/read', { text: `rice, ${phone}`, lng, lat }),
      await send(
        'POST',
        '/campaign',
        t.campaignBody({
          title: `${name} of ${street}`,
          contactPhone: phone,
          contactEmail: email,
          location: { type: 'Point', coordinates: [lng, lat], address: street },
        }),
        person,
      ),
      await send('GET', `/campaign/${campaign.slug}`, undefined, person),
      // Old addresses, made up ones, and the search of an admin
      await send('PATCH', `/users/resetPassword/${code}`, {}),
      await send('GET', `/campaign/nearby?lng=${lng}&lat=${lat}`),
      await send('GET', `/places/search?q=${encodeURIComponent(street)}`),
      await send('GET', `/users/${email}`),
      await send('GET', `/admin/users?search=${email}`, undefined, admin),
      await send('GET', `/admin/users?search=${phone}`, undefined, admin),
    ];
    const pages = [
      await t.open(`/reset-password/${code}`),
      await t.open(`/admin/users?search=${email}`),
    ];
    for (const res of [...answers, ...pages]) {
      assert.doesNotMatch(await lineOf(res), /https?:|\?/);
      statuses.push(res.status);
    }
  };
  await sendAll();
  assert.ok(statuses.includes(200) && statuses.includes(401));
  assert.equal(statuses.filter((status) => status >= 500).length, 0);

  // Now everything fails, with errors that repeat what was sent
  const everything = `{ name: "${name}", email: "${email}", street: "${street}" } ${email} ${phone} [ ${lng}, ${lat} ] ${code} ${person.token} ${person.id}`;
  const fail = () => {
    throw Object.assign(new Error(everything), { keyValue: PRIVATE });
  };
  for (const [owner, method] of [
    [t.User, 'findOne'],
    [t.Campaign, 'aggregate'],
    [t.Campaign, 'create'],
    [t.Campaign, 'findOne'],
  ]) {
    context.mock.method(owner, method, fail);
  }
  t.addressSearch.respond = fail;
  t.gemini.respond = fail;
  statuses.length = 0;
  await sendAll();
  assert.ok(statuses.filter((status) => status >= 500).length >= 8, statuses);

  const lines = written();
  assert.ok(
    lines.some((line) => line.startsWith('Unexpected error (request ')),
  );
  for (const secret of secrets) {
    const found = lines.find((line) =>
      line.toLowerCase().includes(secret.toLowerCase()),
    );
    assert.equal(found, undefined, `${secret} is in the log`);
  }
});
