/** The website, the API and the live connection on one address. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const site = fs.mkdtempSync(path.join(os.tmpdir(), 'utthan-website-'));
process.once('exit', () => fs.rmSync(site, { recursive: true }));
process.env.TEST_WEBSITE_DIR = site;
process.env.TEST_FRONTEND_URL = 'https://utthan.example';

const PAGE = '<!doctype html><title>The website</title>';
const SCRIPT = `console.log(${JSON.stringify('a long script '.repeat(200))})`;
fs.mkdirSync(path.join(site, 'assets'));
fs.writeFileSync(path.join(site, 'index.html'), PAGE);
fs.writeFileSync(path.join(site, 'favicon.svg'), '<svg/>');
fs.writeFileSync(path.join(site, 'assets', 'index-Ab12.js'), SCRIPT);

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

before(() => t.start());
after(t.stop);

describe('pages', () => {
  test('every address of a page answers with the website', async () => {
    for (const address of [
      '/',
      '/campaigns',
      '/campaigns/books-for-the-village',
      '/reset-password',
      '/nobody/knows/this',
      '/%E0%A4%A', // can't be read. The website says that it isn't there
      // Names that only start like an address of the API
      '/apiary',
      '/uploadsomething',
      // What the API refuses, but a link to a pledge really has
      '/campaigns/books?give=a&give=b',
      '/campaigns?__proto__=x&type[$gt]=',
    ]) {
      const res = await t.open(address);
      assert.equal(res.status, 200, address);
      assert.match(res.headers.get('content-type'), /^text\/html/, address);
      assert.equal(await res.text(), PAGE, address);
      // Asked for again each time, because it leads to the newest files
      assert.equal(res.headers.get('cache-control'), 'no-cache', address);
    }
  });

  // Links from before the code came after "#" can still be opened
  test('the log never has the address of a page', async () => {
    const from = t.logLines.length;
    await t.open('/reset-password/0123456789abcdef?email=a@b.example');
    await t.open('/assets/none.js');
    const res = await t.open('/campaigns');
    const id = res.headers.get('x-request-id');
    while (!t.logLines.some((line) => line.includes(id))) {
      await new Promise(setImmediate);
    }
    assert.deepEqual(
      t.logLines.slice(from).map((line) => line.slice(24, -', 0 ms'.length)),
      ['GET page 200', 'GET page 200'],
    );
  });

  test('a page that is still the same is not sent again', async () => {
    const etag = (await t.open('/campaigns')).headers.get('etag');
    const res = await t.open('/campaigns', {
      // Like a browser. Node would ask for a new one in any case
      headers: { 'If-None-Match': etag, 'Cache-Control': 'max-age=0' },
    });
    assert.equal(res.status, 304);
  });

  test('what is not there is a 404, and never a page', async () => {
    for (const address of [
      '/api',
      '/api/nothing',
      '/API/nothing',
      '/uploads',
      '/uploads/nothing.png',
      '/uploads/nothing',
      '/socket.io',
      '/assets/index-old.js',
      '/favicon.png',
      '/robots.txt',
      '/.env',
      '/config.env',
      '/../package.json',
      '/assets/..%2f..%2fpackage.json',
    ]) {
      const res = await t.open(address);
      assert.equal(res.status, 404, address);
      assert.match(res.headers.get('content-type'), /json/, address);
    }
  });

  test('only opening a page gives one', async () => {
    const res = await t.open('/campaigns', { method: 'POST' });
    assert.equal(res.status, 404);
    const head = await t.open('/campaigns', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
  });
});

describe('files', () => {
  test('those with a name of their own are kept for a year', async () => {
    const res = await t.open('/assets/index-Ab12.js');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.equal(
      res.headers.get('cache-control'),
      'public, max-age=31536000, immutable',
    );
    assert.ok(res.headers.get('content-encoding'), 'sent compressed');
    assert.equal(await res.text(), SCRIPT);
  });

  test('others are asked for again', async () => {
    const res = await t.open('/favicon.svg');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control'), /max-age=0/);
  });
});

describe('the API on the same address', () => {
  test('answers as always', async () => {
    const res = await t.request('GET', '/campaign');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'success');
    // This is only fine for a page
    const refused = await t.request('GET', '/campaign?type=a&type=b');
    assert.equal(refused.status, 400);
  });
});

// In production it is also "Secure", see server.test.js
test('the login cookie works without encryption on this computer', async () => {
  const body = {
    name: 'Asha',
    email: 'asha@example.com',
    password: t.PASSWORD,
    passwordConfirm: t.PASSWORD,
  };
  const { headers } = await t.request('POST', '/users/signup', { body });
  const [cookie] = headers.getSetCookie();
  assert.match(cookie, /; HttpOnly; SameSite=Lax$/);
});

describe('what the browser may do', () => {
  /** { 'img-src': ["'self'", …], … } */
  const readPolicy = (res) =>
    Object.fromEntries(
      res.headers
        .get('content-security-policy')
        .split(';')
        .map((line) => line.trim().split(' '))
        .map(([name, ...sources]) => [name, sources]),
    );

  test('is exactly this, on every kind of answer', async () => {
    for (const address of ['/', '/assets/index-Ab12.js', '/api/nothing']) {
      assert.deepEqual(
        readPolicy(await t.open(address)),
        {
          'default-src': ["'self'"],
          'base-uri': ["'self'"],
          'object-src': ["'none'"],
          'frame-ancestors': ["'self'"],
          'script-src': [
            "'self'",
            'https://checkout.razorpay.com',
            'https://accounts.google.com/gsi/client',
          ],
          'script-src-attr': ["'none'"],
          'style-src': [
            "'self'",
            "'unsafe-inline'",
            'https://accounts.google.com/gsi/style',
          ],
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://tile.openstreetmap.org',
          ],
          'connect-src': [
            "'self'",
            'wss://utthan.example',
            'https://api.razorpay.com',
            'https://checkout.razorpay.com',
            'https://lumberjack.razorpay.com',
            'https://accounts.google.com/gsi/',
          ],
          'frame-src': [
            'https://api.razorpay.com',
            'https://accounts.google.com/gsi/',
          ],
          'form-action': ["'self'", 'https://api.razorpay.com'],
          'upgrade-insecure-requests': [],
        },
        address,
      );
    }
  });

  test('Google can answer from its window, and maps know who asks', async () => {
    const { headers } = await t.open('/');
    assert.equal(
      headers.get('cross-origin-opener-policy'),
      'same-origin-allow-popups',
    );
    assert.equal(
      headers.get('referrer-policy'),
      'strict-origin-when-cross-origin',
    );
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(headers.get('x-powered-by'), null);
  });
});
