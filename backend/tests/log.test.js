const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

/** The log as it is with this NODE_ENV. */
const load = (environment = 'development') => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = environment;
  const file = require.resolve('../utils/log');
  delete require.cache[file];
  const log = require(file);
  process.env.NODE_ENV = before;
  return log;
};

/** What it writes when something goes wrong. */
const write = (context, environment, ...args) => {
  const { mock } = context.mock.method(console, 'error', () => {});
  load(environment).error(...args);
  const { arguments: parts } = mock.calls.at(-1);
  assert.equal(parts.length, 1);
  mock.restore();
  return parts[0];
};

const CODE = 'b7e23ec29af22b0b4e41da31e868d57226121c84ad8a5a1e0e4d9b0b8f1c2d3e';
const LOGIN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjY0YiJ9.c2lnbmF0dXJl';

describe('what is taken out', () => {
  const CASES = {
    'an email address': [
      ['asha.rao+x@mail.example.com', '[email]'],
      ['search=asha%40example.com&page=2', 'search=[email]&page=2'],
      ['mailto:asha@example.com?subject=Hi', 'mailto:[email]?subject=Hi'],
      ['to asha@okbank, now', 'to [email], now'],
    ],
    'a phone number': [
      ['9876543210', '[phone]'],
      ['+91 98765 43210', '[phone]'],
      ['+91-98765-43210', '[phone]'],
      ['call (0712) 256 1234.', 'call ([phone].'],
    ],
    'a place': [
      ['lng 79.0882 and lat -21.1458', 'lng [place] and lat [place]'],
      ['[ 79.1, 21.15 ]', '[ [place] ]'],
      ['?lng=79.088&lat=21.146', '?lng=[place]&lat=[place]'],
    ],
    'a code': [
      [`/reset-password#${CODE}`, '/reset-password#[code]'],
      [`/reset-password/${CODE}`, '/reset-password/[code]'],
      [`jwt=${LOGIN};`, 'jwt=[code];'],
      ['for 64b0f0c2a1d3e4f5a6b7c8d9', 'for [code]'],
    ],
    // Without these, nobody could find out what went wrong
    nothing: [
      ['Brevo answered 401 unauthorized.', 'Brevo answered 401 unauthorized.'],
      ['Payment pay_29QQoUBi66xm2f: 50000 INR'],
      ['connect ECONNREFUSED 127.0.0.1:27017'],
      ['Cloudinary: 400 File size too large. Got 10485761'],
      ['after 1.25 seconds, 3.5 times'],
      ['handleDuplicateFieldsDatabaseError'],
    ],
  };
  for (const [what, texts] of Object.entries(CASES)) {
    test(what, (context) => {
      for (const [text, expected = text] of texts) {
        assert.equal(write(context, 'development', text), expected);
      }
    });
  }

  test('from an error, also what the database repeats', (context) => {
    const err = Object.assign(
      new Error(
        `E11000 duplicate key error dup key: { name: "Asha \\"Rao\\"", phone: 9876543210 } at [ 79.0882, 21.1458 ], "Secret Street`,
      ),
      { name: 'MongoServerError', code: 11000, keyValue: { name: 'Asha' } },
    );
    const [first, ...places] = write(
      context,
      'development',
      'Unexpected error',
      err,
    ).split('\n');
    assert.equal(
      first,
      'Unexpected error: MongoServerError 11000: E11000 duplicate key error dup key: { name: "…", phone: [phone] } at [ [place] ], "…"',
    );
    // Where it happened
    assert.match(places[0], /^ {4}at .*log\.test\.js:\d+:\d+/);
  });

  test('from what caused it, and from anything that is thrown', (context) => {
    const say = (err) => write(context, 'development', 'Failed', err);
    const cause = new Error('Path `Asha` is not for asha@example.com');
    const text = say(new TypeError('fetch failed', { cause }));
    assert.match(text, /^Failed: TypeError: fetch failed\n/);
    assert.match(text, /\nCaused by Error: Path "…" is not for \[email\]$/);

    for (const thrown of ['Asha', null, { name: 'Asha' }, 5]) {
      assert.equal(say(thrown), `Failed: Not an error: ${typeof thrown}`);
    }
    // More than one line, which must not look like a place in the code
    const lines = say(new Error('one\nSecret "Street\n    at Asha"'));
    assert.doesNotMatch(lines.split('\n').slice(0, 3).join(), /Street/);
  });
});

describe('how it looks', () => {
  const entry = {
    id: 'abc123',
    method: 'GET',
    route: '/api/campaign/:slug',
    status: 200,
    ms: 12,
  };
  const print = (environment) => {
    const log = load(environment);
    const lines = [];
    log.print = (line) => lines.push(line);
    log.request(entry);
    assert.equal(lines.length, 1);
    return lines[0];
  };

  test('text on your own computer', (context) => {
    assert.match(
      print('development'),
      /^\d\d:\d\d:\d\d {2}abc123 {2}GET \/api\/campaign\/:slug 200, 12 ms$/,
    );
    const { mock } = context.mock.method(console, 'error', () => {});
    const log = load();
    log.during('abc123', () => log.error('It is down'));
    assert.deepEqual(mock.calls[0].arguments, ['It is down (request abc123)']);
  });

  test('JSON in production, always in one line', (context) => {
    const { time, ...rest } = JSON.parse(print('production'));
    assert.ok(Math.abs(Date.now() - Date.parse(time)) < 10_000);
    const { id, ...others } = entry;
    assert.deepEqual(rest, { level: 'info', request: id, ...others });

    const line = write(context, 'production', 'Failed', new Error('one\ntwo'));
    assert.doesNotMatch(line, /\n/);
    const problem = JSON.parse(line);
    assert.equal(problem.level, 'error');
    assert.equal(problem.message, 'Failed');
    assert.match(problem.details, /^Error: one\ntwo\n {4}at /);
    assert.equal('request' in problem, false);
  });
});
