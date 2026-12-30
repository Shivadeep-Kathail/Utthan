/** Photos in Cloudinary instead of a folder on this computer. */
process.env.TEST_CLOUDINARY = 'yes';

const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const t = require('./helpers');
const imageStorage = require('../services/imageStorage');

const { cloudinary } = t;
const { respond } = cloudinary;
const FOLDER = cloudinary.SETTINGS.CLOUDINARY_FOLDER;
const OURS = `https://res.cloudinary.com/test-cloud/image/upload/v1/${FOLDER}/1-a.png`;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==',
  'base64',
);

let user;
let logged;
before(async () => {
  await t.start();
  user = await t.makeUser();
});
after(t.stop);
beforeEach(() => {
  cloudinary.photos.clear();
  cloudinary.requests.length = 0;
  cloudinary.pageSize = 500;
  cloudinary.respond = respond;
  logged = '';
});

/** What goes wrong is written into the log. Collect it, and keep it quiet. */
const listen = (context) =>
  context.mock.method(console, 'error', (...parts) => {
    logged += `${parts.map(String).join(' ')}\n`;
  });

const SECRETS = [
  cloudinary.SETTINGS.CLOUDINARY_API_KEY,
  cloudinary.SETTINGS.CLOUDINARY_API_SECRET,
];
const assertNoSecrets = (text) => {
  for (const secret of SECRETS) assert.ok(!text.includes(secret), text);
};

describe('a new photo', () => {
  test('is kept in our folder, and nothing on this computer', async () => {
    const res = await t.upload(user, PNG, { name: '../../evil.html' });
    assert.equal(res.status, 200, res.text);
    const [[id, photo]] = cloudinary.photos;
    assert.match(id, new RegExp(`^${FOLDER}/\\d+-[0-9a-f]{16}$`));
    assert.equal(res.data.url, photo.address);
    assert.deepEqual(photo.content, PNG);
    assert.deepEqual(fs.readdirSync(t.uploadDir), []);
  });

  test('is made smaller, without the place where it was taken', async () => {
    await t.upload(user, PNG);
    const [{ options }] = cloudinary.photos.values();
    assert.deepEqual(options, {
      asset_folder: FOLDER,
      overwrite: 'false',
      transformation: 'c_limit,fl_force_strip,h_2000,w_2000',
    });
  });

  test('is refused before Cloudinary sees it when it is not an image', async () => {
    assert.equal((await t.upload(user, 'alert(1)')).status, 400);
    assert.deepEqual(cloudinary.requests, []);
  });

  test('can be refused by Cloudinary, and people hear what to do', async (context) => {
    listen(context);
    const reason = 'Image size too large. Maximum is 25 megapixels';
    cloudinary.respond = () => cloudinary.fail(400, reason);
    const res = await t.upload(user, PNG);
    assert.equal(res.status, 400);
    assert.match(res.json.message, /25 megapixels.*another/);
    assert.match(logged, /Cloudinary: 400.*too large/);
  });

  const DOWN = {
    'the key is wrong': [
      () =>
        cloudinary.fail(
          401,
          `Unknown API key ${SECRETS[0]}, or ${SECRETS[1]} is wrong`,
        ),
      /Cloudinary: 401 Unknown API key/,
    ],
    'too much was asked': [
      () => cloudinary.fail(420, 'Rate Limit Exceeded'),
      /Cloudinary: 420/,
    ],
    'it answers with a page': [
      () => new Response('<h1>Bad gateway</h1>', { status: 502 }),
      /Cloudinary: 502/,
    ],
    'it says yes, but not where': [
      () => Response.json({}),
      /Cloudinary: .*address/,
    ],
    'its address is not in our folder': [
      () => Response.json({ secure_url: OURS.replace(FOLDER, 'other') }),
      /Cloudinary: .*address/,
    ],
    'it cannot be reached': [
      () => {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
      },
      /Cloudinary: .*ECONNRESET/,
    ],
    'it takes too long': [
      () => {
        throw new DOMException('Too slow', 'TimeoutError');
      },
      /Cloudinary: no answer within \d+ seconds/,
    ],
  };
  for (const [name, [answer, reason]] of Object.entries(DOWN)) {
    test(`waits for later when ${name}`, async (context) => {
      listen(context);
      cloudinary.respond = answer;
      const res = await t.upload(user, PNG);
      assert.equal(res.status, 503);
      assert.match(res.json.message, /can't be stored right now.*try again/i);
      assert.match(logged, reason);
      assertNoSecrets(res.text + logged);
    });
  }
});

describe('the photos in our folder', () => {
  test('are all listed, also over several pages', async () => {
    cloudinary.pageSize = 2;
    const DAY = 24 * 60 * 60 * 1000;
    const added = [1, 2, 3, 4, 5].map((number) =>
      cloudinary.add(`${FOLDER}/${number}-x`, { age: number * DAY }),
    );
    // Its name only starts like ours
    cloudinary.add(`${FOLDER}-live/6-x`);
    // Put there by hand. We can't know what they are for
    cloudinary.add(`${FOLDER}/logos/7-x`);
    cloudinary.add(`${FOLDER}/a photo`);

    const listed = await imageStorage.list();
    assert.deepEqual(
      listed.map(({ address }) => address),
      added,
    );
    const age = Date.now() - listed[2].savedAt;
    assert.ok(Math.abs(age - 3 * DAY) < 5000, String(age));
    assert.ok(cloudinary.requests.length >= 3);
  });

  test('are never only half a list', async () => {
    cloudinary.pageSize = 1;
    [1, 2, 3].forEach((number) => cloudinary.add(`${FOLDER}/${number}-x`));
    cloudinary.respond = (request) =>
      request.query.next_cursor === '2'
        ? cloudinary.fail(500, 'Something broke')
        : respond(request);
    await assert.rejects(imageStorage.list(), /^Error: Cloudinary: 500/);

    cloudinary.respond = () => Response.json({ nothing: 'useful' });
    await assert.rejects(imageStorage.list(), /^Error: Cloudinary: /);
  });

  test('can be deleted, also from the copies around the world', async () => {
    const address = cloudinary.add(`${FOLDER}/1-x`);
    cloudinary.add(`${FOLDER}/2-x`);
    await imageStorage.remove(address);
    assert.deepEqual([...cloudinary.photos.keys()], [`${FOLDER}/2-x`]);
    assert.deepEqual(cloudinary.requests.at(-1).fields, {
      public_id: `${FOLDER}/1-x`,
      invalidate: 'true',
    });
    await imageStorage.remove(address); // is already gone

    cloudinary.respond = () => Response.json({ result: 'error' });
    await assert.rejects(imageStorage.remove(address), /^Error: Cloudinary: /);
  });

  test('no others can be deleted', async () => {
    const other = cloudinary.add('utthan-live/1-x');
    for (const address of [other, 'https://example.com/a.png', '']) {
      await assert.rejects(async () => imageStorage.remove(address));
    }
    assert.deepEqual(cloudinary.requests, []);
    assert.equal(cloudinary.photos.size, 1);
  });

  test('those from before are still on this computer', async () => {
    const file = path.join(t.uploadDir, 'old.png');
    fs.writeFileSync(file, PNG);
    assert.equal((await t.open('/uploads/old.png')).status, 200);
    await imageStorage.remove('/uploads/old.png');
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(cloudinary.requests, []);
  });
});

describe('addresses of photos on a campaign', () => {
  const create = (fields) =>
    t.request('POST', '/campaign', { as: user, body: t.campaignBody(fields) });

  test('what an upload returns can be used, and uploads from before', async () => {
    const { url } = (await t.upload(user, PNG)).data;
    const images = [url, '/uploads/1-a.png', OURS];
    const res = await create({ coverImage: url, images });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.data.campaign.coverImage, url);
    assert.deepEqual(res.data.campaign.images, images);

    const body = { image: url };
    const person = await t.request('PATCH', '/users/updateMe', {
      as: user,
      body,
    });
    assert.equal(person.status, 200, person.text);
  });

  test('only our own folder counts', async () => {
    for (const image of [
      OURS.replace('test-cloud', 'another-cloud'),
      OURS.replace(FOLDER, 'another-folder'),
      OURS.replace(`${FOLDER}/`, `${FOLDER}/deeper/`),
      OURS.replace(`${FOLDER}/`, `${FOLDER}-live/`),
      OURS.replace(`${FOLDER}/`, ''),
      // Every change would be another picture that we pay for
      OURS.replace('/v1/', '/w_5000/v1/'),
      OURS.replace('/v1/', '/l_text:Arial_80:Hello/v1/'),
      OURS.replace('/upload/', '/fetch/'),
      OURS.replace('https:', 'http:'),
      OURS.replace('res.cloudinary.com', 'res.cloudinary.com.evil.example'),
      OURS.replace('res.cloudinary.com', 'resxcloudinary.com'),
      OURS.replace('.png', '.svg'),
      `${OURS}?a=b`,
      `${OURS}\n`,
      `x${OURS}`,
    ]) {
      const res = await create({ coverImage: image });
      assert.equal(res.status, 400, image);
      assert.match(res.json.message, /uploaded image/);
    }
  });
});

test('the browser may load photos from our space there, and no other', async () => {
  const policy = (await t.open('/')).headers.get('content-security-policy');
  assert.match(
    policy,
    /img-src [^;]* https:\/\/res\.cloudinary\.com\/test-cloud\/(;|$)/,
  );
  assert.equal(policy.split('cloudinary').length, 2);
});
