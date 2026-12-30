/**
 * scripts/cleanImages.js, with photos in Cloudinary. A mistake there deletes
 * the photos of the live site, so most of this is about when it refuses. For
 * those in a folder on this computer, see scripts.test.js.
 */
process.env.TEST_CLOUDINARY = 'yes';

const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const t = require('./helpers');
const cleanImages = require('../scripts/cleanImages');

const { cloudinary } = t;
const { respond } = cloudinary;
const { CLOUDINARY_FOLDER: FOLDER, ...KEYS } = cloudinary.SETTINGS;
const DAY = 24 * 60 * 60 * 1000;

let user;
let events; // what it says and what it deletes, in this order
let used, unused; // addresses
before(async () => {
  await t.start();
  user = await t.makeUser();
});
after(t.stop);

const add = (name, age = 2 * DAY) =>
  cloudinary.add(`${FOLDER}/${name}`, { age });
const stored = () =>
  [...cloudinary.photos.values()].map(({ address }) => address).sort();
const setPhotos = ({ _id }, fields) =>
  t.Campaign.collection.updateOne({ _id }, { $set: fields });

const answer = (request) => {
  if (request.action === 'POST image/destroy') {
    events.push(`deleted ${request.fields.public_id}`);
  }
  return respond(request);
};
const wasDeleted = () => events.filter((event) => event.startsWith('deleted'));

/** The database of the tests is on this computer, which is refused, too. */
const clean = (options) =>
  cleanImages({
    host: 'cluster.example',
    say: (line) => events.push(line),
    ...options,
  });
const FIX = { fix: true, folder: FOLDER };

beforeEach(async () => {
  cloudinary.photos.clear();
  cloudinary.requests.length = 0;
  cloudinary.pageSize = 500;
  cloudinary.respond = answer;
  Object.assign(process.env, cloudinary.SETTINGS);
  events = [];
  await t.Campaign.deleteMany({});

  used = [add('1-cover'), add('2-gallery'), add('3-deleted'), add('4-person')];
  unused = [add('5-unused'), add('6-unused')];
  add('7-new', DAY / 2); // somebody may still be filling in the form
  await t.makeCampaign(user, { coverImage: used[0], images: [used[1]] });
  // It can still be restored
  await t.makeCampaign(user, { coverImage: used[2], isDeleted: true });
  await t.User.collection.updateOne(
    { email: user.email },
    { $set: { image: used[3] } },
  );
});

const SUMMARY = [
  `Folder: ${FOLDER} in Cloudinary`,
  /^Database: test_[0-9a-f]{12}$/,
  'Photos: 7',
  'Not used: 2',
];
const assertSummary = (lines) => {
  SUMMARY.forEach((expected, i) => {
    if (typeof expected === 'string') assert.equal(lines[i], expected);
    else assert.match(lines[i], expected);
  });
};

describe('unused photos in Cloudinary', () => {
  test('are only counted without --fix', async () => {
    const all = stored();
    assert.deepEqual(await clean(), unused);
    assertSummary(events);
    assert.deepEqual(events.slice(4, 6), unused);
    assert.match(
      events.at(-1),
      new RegExp(`^Nothing was deleted\\..* with --fix --folder=${FOLDER}$`),
    );
    assert.deepEqual(stored(), all);
    assert.deepEqual(wasDeleted(), []);
  });

  test('are deleted with --fix, after it showed what and where', async () => {
    const others = stored().filter((address) => !unused.includes(address));
    // Another site in the same account, with a name that starts like ours
    const live = cloudinary.add(`${FOLDER}-live/8-x`, { age: 9 * DAY });

    assert.deepEqual(await clean(FIX), unused);
    assertSummary(events);
    assert.deepEqual(events.slice(4), [
      ...unused,
      `deleted ${FOLDER}/5-unused`,
      `deleted ${FOLDER}/6-unused`,
      'Deleted 2 photo(s).',
    ]);
    assert.deepEqual(stored(), [...others, live].sort());

    assert.deepEqual(await clean(FIX), []);
  });

  test('a photo counts as used in any size, version, format or ending', async () => {
    const campaign = await t.makeCampaign(user);
    const [address] = unused;
    for (const form of [
      address.replace('/v1767100000/', '/v1/'),
      address.replace('/v1767100000/', '/'),
      address.replace('/upload/', '/upload/c_fill,w_400/f_auto,q_auto/'),
      address.replace('.png', '.webp'),
      address.replace('.png', ''),
      address.replace(`${FOLDER}/`, `${FOLDER}%2F`),
      address.replace('5-unused', '5%2Dunused'),
      `${address}?_a=BAMAAA`,
      `${address}#top`,
      address.replace('https:', 'http:'),
      address.toUpperCase(),
    ]) {
      await setPhotos(campaign, { coverImage: form, images: [] });
      assert.deepEqual(await clean(), [unused[1]], form);
      await setPhotos(campaign, { coverImage: '', images: ['', form] });
      assert.deepEqual(await clean(), [unused[1]], form);
    }
  });

  test('what it cannot read never counts as unused', async () => {
    const campaign = await t.makeCampaign(user);
    const strange = { coverImage: null, images: [null, 5, '%E0%A4%A', '%'] };
    await setPhotos(campaign, strange);
    cloudinary.photos.get(`${FOLDER}/5-unused`).createdAt = {
      toISOString: () => 'some day',
    };
    assert.deepEqual(await clean(), [unused[1]]);
  });
});

/** It ends with this reason, and every photo is still there. */
const assertRefused = async (options, reason) => {
  const all = stored();
  await assert.rejects(clean(options), (err) => {
    assert.match(err.message, reason);
    for (const key of [KEYS.CLOUDINARY_API_KEY, KEYS.CLOUDINARY_API_SECRET]) {
      assert.ok(!err.message.includes(key), err.message);
    }
    return true;
  });
  assert.deepEqual(stored(), all);
  assert.deepEqual(wasDeleted(), []);
};

describe('nothing is deleted', () => {
  test('when the folder is not typed out', async () => {
    await assertRefused({ fix: true }, /--folder=<name>/);
    assert.deepEqual(cloudinary.requests, []);
  });

  test('when it is not the one in the settings', async () => {
    for (const folder of [
      'utthan-live',
      `${FOLDER}-live`,
      FOLDER.toUpperCase(),
      `${FOLDER}/`,
      ` ${FOLDER}`,
      '',
    ]) {
      await assertRefused({ fix: true, folder }, /not the one in the settings/);
      await assertRefused({ folder }, /not the one in the settings/);
    }
    assert.deepEqual(cloudinary.requests, []);
  });

  test('when the settings have no folder', async () => {
    for (const nothing of ['', '  ']) {
      process.env.CLOUDINARY_FOLDER = nothing;
      const missing = /^Missing setting: CLOUDINARY_FOLDER$/;
      await assertRefused(FIX, missing);
      await assertRefused({ fix: true, folder: nothing }, missing);
      await assertRefused({}, missing);
    }
    assert.deepEqual(cloudinary.requests, []);
  });

  test('when the keys are missing, but a folder was typed out', async () => {
    Object.keys(cloudinary.SETTINGS).forEach((name) => {
      process.env[name] = '';
    });
    await assertRefused(FIX, /not in Cloudinary/);
  });

  test('when no campaign in this database uses a photo from there', async () => {
    const reason = /no campaign in the database "test_\w+" uses a photo/;
    // The database of somebody who only tries things out
    await t.Campaign.deleteMany({});
    await assertRefused(FIX, reason);
    // It showed where it is, so that people see their mistake
    assert.equal(events[0], SUMMARY[0]);
    assert.match(events[1], SUMMARY[1]);

    await t.makeCampaign(user, { images: ['/uploads/1-a.png'] });
    const elsewhere = await t.makeCampaign(user);
    await setPhotos(elsewhere, {
      coverImage: used[0].replace('1-cover', '9-elsewhere'),
      images: ['https://example.com/a.png'],
    });
    await assertRefused(FIX, reason);
  });

  test('when that folder is empty', async () => {
    cloudinary.photos.clear();
    await assertRefused(FIX, /no campaign/);
  });

  test('when the database is on this computer', async () => {
    for (const host of ['localhost', '127.0.0.1', '::1', undefined]) {
      await assertRefused({ ...FIX, host }, /on this computer/);
    }
    assert.deepEqual(cloudinary.requests, []);
  });

  test('when Cloudinary fails in the middle of the list', async () => {
    cloudinary.pageSize = 2;
    cloudinary.respond = (request) =>
      request.query.next_cursor === '4'
        ? cloudinary.fail(500, 'Something broke')
        : answer(request);
    await assertRefused(FIX, /^Cloudinary: 500 Something broke$/);
  });

  test('when Cloudinary refuses the key', async () => {
    process.env.CLOUDINARY_API_SECRET = 'wrong';
    await assertRefused(FIX, /^Cloudinary: 401/);
  });

  test('when the database fails before it knows what is used', async (context) => {
    for (const { collection } of [t.Campaign, t.User]) {
      const mocked = context.mock.method(collection, 'find', () => {
        throw new Error('The database is gone');
      });
      await assertRefused(FIX, /The database is gone/);
      mocked.mock.restore();
    }
  });
});

test('when Cloudinary fails in the middle of deleting, it stops there', async () => {
  unused.push(add('8-unused'));
  const others = stored().filter((address) => !unused.includes(address));
  cloudinary.respond = (request) =>
    request.fields.public_id === `${FOLDER}/6-unused`
      ? cloudinary.fail(500, 'Something broke')
      : answer(request);
  await assert.rejects(
    clean(FIX),
    /^Error: Deleted 1 of 3 photo\(s\), then: Cloudinary: 500 Something broke$/,
  );
  assert.deepEqual(stored(), [...others, unused[1], unused[2]].sort());
});

describe('in the terminal', () => {
  /** With the temporary database, and without a way to Cloudinary. */
  const run = (args, settings = {}) =>
    new Promise((resolve) => {
      const script = spawn(
        process.execPath,
        [path.join(__dirname, '../scripts/cleanImages.js'), ...args],
        {
          env: {
            ...process.env,
            DATABASE: `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/clean_test?directConnection=true`,
            DATABASE_PWD: 'none',
            ...settings,
          },
        },
      );
      let output = '';
      script.stdout.on('data', (text) => (output += text));
      script.stderr.on('data', (text) => (output += text));
      script.once('close', (code) => {
        for (const name of ['CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
          assert.ok(!output.includes(KEYS[name]), output);
        }
        resolve({ code, output });
      });
    });

  test('every reason to refuse is shown, and it ends with an error', async () => {
    for (const [args, settings, reason] of [
      [['--fix'], {}, /--folder=<name>/],
      [['--fix', '--folder=other'], {}, /not the one in the settings/],
      [['--fix', `--folder=${FOLDER}`], {}, /on this computer/],
      [
        ['--fix', `--folder=${FOLDER}`],
        { CLOUDINARY_FOLDER: '' },
        /^Missing setting: CLOUDINARY_FOLDER$/m,
      ],
      // It goes as far as asking for the list
      [[], {}, /^Cloudinary: .*EOFFLINE/m],
      [['--folder'], {}, /Usage: /],
      [['--fix', FOLDER], {}, /Usage: /],
      [['--force'], {}, /Usage: /],
    ]) {
      const { code, output } = await run(args, settings);
      assert.equal(code, 1, output);
      assert.match(output, reason);
      assert.doesNotMatch(output, /Deleted/);
    }
  });
});
