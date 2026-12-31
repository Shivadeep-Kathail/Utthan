const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const t = require('./helpers');
const checkAddressSearch = require('../scripts/checkAddressSearch');

const { addressSearch: osm } = t;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const CONTACT = 'contact@utthan.example';

before(() => t.start());
after(() => t.stop());

beforeEach(() => {
  osm.asked.length = 0;
  osm.respond = osm.find;
});

/** The service as it is after a start of the server, with these settings. */
const load = (settings = {}) => {
  const names = ['ADDRESS_SEARCH_CONTACT', 'ADDRESS_SEARCH_URL'];
  names.forEach((name) => {
    process.env[name] = settings[name] ?? '';
  });
  const file = require.resolve('../services/addressSearch');
  delete require.cache[file];
  const { search } = require(file);
  names.forEach((name) => {
    process.env[name] = '';
  });
  return search;
};

/** Everything that doesn't wait for the clock is done after this. */
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise(setImmediate);
};

/** Stop the clock. It only moves when the test says so. */
const holdClock = (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  return async (ms) => {
    await settle();
    // In steps, because what a timer starts can wait for another one
    for (let left = ms; left > 0; left -= 100) {
      context.mock.timers.tick(Math.min(left, 100));
      await settle();
    }
  };
};

/** Collect how a search ends, and when. */
const watch = (promise) => {
  const search = {};
  promise.then(
    (places) => Object.assign(search, { places, at: Date.now() }),
    (error) => Object.assign(search, { error, at: Date.now() }),
  );
  return search;
};

const textOf = ({ url }) => url.searchParams.get('q');
/** Remember when they were asked for what. */
const keepTimes = () => {
  const times = [];
  osm.respond = (request) => {
    times.push([textOf(request), Date.now()]);
    return osm.find();
  };
  return times;
};

/** An answer that takes this long, or until nobody waits for it any more. */
const answerAfter = (ms) => (request) =>
  new Promise((resolve, reject) => {
    setTimeout(() => resolve(osm.find()), ms);
    request.signal.addEventListener('abort', () =>
      reject(request.signal.reason),
    );
  });

describe('what they are told', () => {
  test('the text, and who we are', async () => {
    const search = load({ ADDRESS_SEARCH_CONTACT: ` ${CONTACT} ` });
    await search('  Sitabuldi,   Nagpur ');
    const [{ url, headers }] = osm.asked;
    assert.equal(url.origin + url.pathname, `https://${osm.HOST}/search`);
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      format: 'json',
      addressdetails: '1',
      limit: '5',
      'accept-language': 'en',
      q: 'Sitabuldi, Nagpur',
    });
    assert.deepEqual(headers, {
      'User-Agent': `Utthan (http://frontend.test; ${CONTACT})`,
    });
  });

  test('without a contact address, only the name and address of the site', async () => {
    await load()('Nagpur');
    assert.deepEqual(osm.asked[0].headers, {
      'User-Agent': 'Utthan (http://frontend.test)',
    });
  });

  test('another service gets the same, with its own key', async (context) => {
    const { fetch } = globalThis;
    context.after(() => {
      globalThis.fetch = fetch;
    });
    const asked = [];
    globalThis.fetch = async (url) => {
      asked.push(url.href);
      return Response.json({ error: 'Unable to geocode' }, { status: 404 });
    };
    const search = load({
      ADDRESS_SEARCH_URL: 'https://other.example/v1/search?key=secret-key',
    });
    // This is how it says that there is no such place
    assert.deepEqual(await search('Nowhere'), []);
    assert.deepEqual(asked, [
      'https://other.example/v1/search?key=secret-key&format=json&addressdetails=1&limit=5&accept-language=en&q=Nowhere',
    ]);
  });
});

test('each place has its address, and its city and state', async () => {
  const CASES = [
    [{ suburb: 'Hazratganj', city: 'Lucknow', state: 'Uttar Pradesh' }],
    [{ state_district: 'Lucknow', state: 'Uttar Pradesh' }],
    [{ village: 'Lucknow', county: 'Other', state: 'Uttar Pradesh' }],
    // The state isn't said twice
    [{ city: 'New Delhi', state: 'Delhi' }, 'New Delhi'],
    [{ state: 'Goa' }, 'Goa'],
    [{}, 'Somewhere, India'],
    [undefined, 'Somewhere, India'],
  ];
  osm.respond = () =>
    Response.json(
      CASES.map(([address], i) => ({
        place_id: i,
        display_name: 'Somewhere, India',
        lat: '26.85',
        lon: '80.94',
        address,
      })),
    );
  assert.deepEqual(
    await load()('Lucknow'),
    CASES.map(([, city = 'Lucknow, Uttar Pradesh'], id) => ({
      id,
      address: 'Somewhere, India',
      city,
      lng: 80.94,
      lat: 26.85,
    })),
  );
});

describe('one search after the other', () => {
  test('with more than a second between them', async (context) => {
    const pass = holdClock(context);
    const search = load();
    const times = keepTimes();
    const all = ['Agra', 'Pune', 'Delhi'].map((text) => watch(search(text)));
    await pass(1000);
    assert.deepEqual(times, [['Agra', 0]]);
    await pass(3000);
    assert.deepEqual(times, [
      ['Agra', 0],
      ['Pune', 1100],
      ['Delhi', 2200],
    ]);
    assert.ok(all.every(({ places }) => places.length === 1));

    // The first one after a while doesn't wait
    watch(search('Mumbai'));
    await settle();
    assert.deepEqual(times.at(-1), ['Mumbai', 4000]);
  });

  test('and never two at the same time', async (context) => {
    const pass = holdClock(context);
    const search = load();
    osm.respond = answerAfter(3000);
    const all = ['Agra', 'Pune'].map((text) => watch(search(text)));
    await pass(2900);
    assert.deepEqual(osm.asked.map(textOf), ['Agra']);
    await pass(100);
    assert.deepEqual(osm.asked.map(textOf), ['Agra', 'Pune']);
    assert.equal(all[0].places.length, 1);
  });
});

describe('the same search is asked once', () => {
  test('for a day, however it is written', async (context) => {
    const pass = holdClock(context);
    const search = load();
    const places = await search('New Delhi');
    for (const text of ['new delhi', ' NEW   DELHI ', 'New Delhi']) {
      assert.equal(await search(text), places);
    }
    assert.equal(osm.asked.length, 1);

    context.mock.timers.setTime(DAY - 1);
    await search('New Delhi');
    assert.equal(osm.asked.length, 1);
    context.mock.timers.setTime(DAY);
    const again = watch(search('New Delhi'));
    await pass(1100);
    assert.equal(again.places.length, 1);
    assert.equal(osm.asked.length, 2);
  });

  test('also when there is nothing to find', async () => {
    const search = load();
    osm.respond = () => Response.json([]);
    assert.deepEqual(await search('Xyzzy'), []);
    assert.deepEqual(await search('Xyzzy'), []);
    assert.equal(osm.asked.length, 1);
  });

  test('also while it is on its way', async (context) => {
    const pass = holdClock(context);
    const search = load();
    osm.respond = answerAfter(500);
    const all = ['Agra', 'agra', 'AGRA'].map((text) => watch(search(text)));
    await pass(500);
    assert.ok(all.every(({ places }) => places.length === 1));
    assert.equal(osm.asked.length, 1);
  });

  test('of the last thousand', async (context) => {
    const pass = holdClock(context);
    const search = load();
    for (let i = 0; i <= 1000; i += 1) {
      const one = watch(search(`Town ${i}`));
      await settle();
      context.mock.timers.tick(1100);
      await settle();
      assert.ok(one.places, `Town ${i}`);
    }
    assert.equal(osm.asked.length, 1001);
    watch(search('Town 1'));
    await settle();
    assert.equal(osm.asked.length, 1001);
    watch(search('Town 0'));
    await pass(1100);
    assert.equal(osm.asked.length, 1002);
  });
});

describe('when it is slow, refuses or is down', () => {
  test('nobody waits longer than 5 seconds, with the queue', async (context) => {
    const pass = holdClock(context);
    const search = load();
    osm.respond = answerAfter(60 * SECOND);
    const first = watch(search('Agra'));
    await pass(2000);
    const second = watch(search('Pune'));
    await pass(2900);
    assert.deepEqual([first, second], [{}, {}]);
    await pass(200);
    assert.equal(first.at, 5000);
    assert.match(first.error.message, /no answer within 5 seconds/);
    assert.equal(osm.asked[0].signal.aborted, true);

    // The next one gets its turn, but had to wait for it
    assert.deepEqual(osm.asked.map(textOf), ['Agra', 'Pune']);
    await pass(2000);
    assert.equal(second.at, 7000);

    // What nobody waits for any more isn't asked
    osm.asked.length = 0;
    const texts = ['One', 'Two', 'Three'];
    texts.forEach((text) => watch(search(text)));
    await pass(5000);
    osm.respond = osm.find;
    await pass(5000);
    assert.deepEqual(osm.asked.map(textOf), ['One']);
    const later = watch(search('Two'));
    await pass(100);
    assert.equal(later.places.length, 1);
  });

  for (const status of [401, 403, 429, 503]) {
    test(`after a ${status} it isn't asked for a minute`, async (context) => {
      const pass = holdClock(context);
      const search = load();
      await search('Known');
      await pass(2000);
      osm.asked.length = 0;
      osm.respond = () => new Response('<h1>Blocked</h1>', { status });

      const [refused, waiting] = ['Agra', 'Pune'].map((text) =>
        watch(search(text)),
      );
      await pass(1100);
      assert.equal(refused.error.status, status);
      assert.equal(refused.error.isPaused, undefined);
      assert.match(refused.error.message, new RegExp(`refused with ${status}`));
      assert.equal(waiting.error.isPaused, true);

      // At once, and what is known still works
      const next = watch(search('Delhi'));
      await settle();
      assert.equal(next.error.isPaused, true);
      assert.equal((await search('Known')).length, 1);
      assert.equal(osm.asked.length, 1);

      osm.respond = osm.find;
      await pass(MINUTE);
      const later = watch(search('Agra'));
      await settle();
      assert.equal(later.places.length, 1);
    });
  }

  const PROBLEMS = {
    'it answered 500': () => new Response('Error', { status: 500 }),
    'it answered 404': () => new Response('Not found', { status: 404 }),
    "the answer isn't a list": () => new Response('<h1>Hello</h1>'),
    "isn't a list of places": () => Response.json({ places: [] }),
    'the request failed \\(ENOTFOUND\\)': () => {
      const cause = Object.assign(new Error('x'), { code: 'ENOTFOUND' });
      throw new TypeError('fetch failed', { cause });
    },
  };
  for (const [message, respond] of Object.entries(PROBLEMS)) {
    test(`${message}: the next search tries again`, async (context) => {
      const pass = holdClock(context);
      const search = load();
      osm.respond = respond;
      const failed = watch(search('Secret Street'));
      await pass(1100);
      assert.match(
        failed.error.message,
        new RegExp(`^Address search: .*${message}`),
      );
      assert.doesNotMatch(failed.error.stack, /Secret/);
      osm.respond = osm.find;
      const next = watch(search('Secret Street'));
      await settle();
      assert.equal(next.places.length, 1);
    });
  }
});

describe('POST /api/places/search', () => {
  const search = (body) => t.request('POST', '/places/search', { body });

  test('is for everyone', async () => {
    const res = await search({ text: 'Nagpur' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.results, 1);
    assert.deepEqual(res.data.places, [
      {
        id: 1,
        address: 'Nagpur, India',
        city: 'Nagpur, India',
        lng: 79.08,
        lat: 21.14,
      },
    ]);
    assert.equal((await search({ text: 'a'.repeat(500) })).status, 200);
  });

  test('needs a text that can be a place', async () => {
    for (const text of [
      undefined,
      null,
      5,
      '',
      '  ab  ',
      'a'.repeat(501),
      {},
    ]) {
      const res = await search({ text });
      assert.equal(res.status, 400, JSON.stringify(text));
      assert.match(res.json.message, /3 to 500 characters/);
    }
    assert.equal((await search(undefined)).status, 400);
    assert.equal(osm.asked.length, 0);
  });

  // Then it would be in the address
  test('is never a GET', async () => {
    const res = await t.request('GET', '/places/search?text=Nagpur');
    assert.equal(res.status, 404);
  });

  test('says that it is not available, and logs why only once', async (context) => {
    const log = context.mock.method(console, 'error', () => {});
    osm.respond = () => new Response('Blocked', { status: 403 });
    for (const text of ['Secret Street 1', 'Secret Street 2']) {
      const res = await search({ text });
      assert.equal(res.status, 503);
      assert.equal(
        res.json.message,
        'The address search is not available right now.',
      );
    }
    assert.equal(osm.asked.length, 1);
    assert.equal(log.mock.callCount(), 1);
    const line = log.mock.calls[0].arguments.join(' ');
    assert.match(line, /^Address search: refused with 403/);
    assert.doesNotMatch(line, /Secret/);
  });
});

describe('scripts/checkAddressSearch.js', () => {
  const check = async (respond) => {
    osm.respond = respond;
    load(); // so that nothing is known or paused
    const lines = [];
    await checkAddressSearch((line) => lines.push(line));
    return lines;
  };

  test('says whether it was accepted, and how long it took', async () => {
    const [line, ...others] = await check(osm.find);
    assert.match(line, /accepted with 200 after \d+\.\d seconds\.$/);
    assert.deepEqual(others, []);
    assert.equal(textOf(osm.asked[0]), 'Nagpur');

    const [refused] = await check(() => new Response('', { status: 403 }));
    assert.match(refused, /refused with 403.* After \d+\.\d seconds\.$/);
    const [empty] = await check(() => Response.json([]));
    assert.match(empty, /without Nagpur/);
  });

  // It runs before the server, which has to start in any case
  test('ends well when nothing works', () => {
    const file = path.join(__dirname, '../scripts/checkAddressSearch.js');
    for (const NODE_ENV of ['test', 'production']) {
      const { status, stdout, stderr } = spawnSync(process.execPath, [file], {
        env: { ...process.env, NODE_ENV },
        encoding: 'utf8',
      });
      assert.equal(status, 0, stderr);
      assert.match(stdout, /the request failed \(EOFFLINE\)\. After \d+\.\d/);
      assert.equal(stderr, '');
    }
  });
});
