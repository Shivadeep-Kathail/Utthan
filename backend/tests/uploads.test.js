const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const t = require('./helpers');

let user;

before(async () => {
  await t.start();
  user = await t.makeUser();
});
after(t.stop);
beforeEach(() => {
  stored().forEach((name) => fs.rmSync(`${t.uploadDir}/${name}`));
});

const stored = () => fs.readdirSync(t.uploadDir);
const bytes = (...parts) =>
  Buffer.concat(parts.map((p) => Buffer.from(p, 'latin1')));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==',
  'base64',
);
const IMAGES = {
  png: PNG,
  jpg: bytes('\xff\xd8\xff\xe0', 'rest of the picture'),
  gif: bytes('GIF89a', 'rest of the picture'),
  webp: bytes('RIFF', '\x24\x00\x00\x00', 'WEBPVP8 ', 'rest of the picture'),
};

describe('real images', () => {
  for (const [extension, content] of Object.entries(IMAGES)) {
    test(`a ${extension} file is stored and can be opened`, async () => {
      const res = await t.upload(user, content);
      assert.equal(res.status, 200);
      assert.match(
        res.data.url,
        new RegExp(`^/uploads/[a-z0-9-]+\\.${extension}$`),
      );
      assert.equal(stored().length, 1);

      const file = await t.open(res.data.url);
      assert.equal(file.status, 200);
      assert.match(file.headers.get('content-type'), /^image\//);
      assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), content);
    });
  }

  test('the name and type sent by the browser are not trusted', async () => {
    const res = await t.upload(user, PNG, {
      name: '../../evil.html',
      type: 'image/gif',
    });
    assert.equal(res.status, 200);
    assert.match(res.data.url, /^\/uploads\/[a-z0-9-]+\.png$/);
  });
});

describe('files that are refused, with nothing left on disk', () => {
  const FAKES = {
    'an HTML page': '<!doctype html><script>alert(1)</script>',
    'an SVG drawing': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'a script': 'alert(1)',
    'a text that mentions PNG': 'PNG WEBP GIF',
    'an audio file that starts like WebP': bytes(
      'RIFF',
      '\x24\x00\x00\x00',
      'WAVEfmt ',
    ),
    'an empty file': '',
  };
  for (const [name, content] of Object.entries(FAKES)) {
    test(`${name} renamed to .png`, async () => {
      const res = await t.upload(user, content);
      assert.equal(res.status, 400);
      assert.match(res.json.message, /JPEG, PNG, WebP or GIF/);
      assert.deepEqual(stored(), []);
    });
  }

  test('an image over 5 MB', async () => {
    const res = await t.upload(
      user,
      Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]),
    );
    assert.equal(res.status, 400);
    assert.match(res.json.message, /too large.*5 MB/i);
    assert.deepEqual(stored(), []);
  });

  test('an image in the wrong field', async () => {
    const form = new FormData();
    form.append('photo', new Blob([PNG], { type: 'image/png' }), 'a.png');
    const res = await t.request('POST', '/upload', { as: user, raw: form });
    assert.equal(res.status, 400);
    assert.deepEqual(stored(), []);
  });

  test('two images at once', async () => {
    const form = new FormData();
    for (const name of ['a.png', 'b.png']) {
      form.append('image', new Blob([PNG], { type: 'image/png' }), name);
    }
    const res = await t.request('POST', '/upload', { as: user, raw: form });
    assert.equal(res.status, 400);
    assert.deepEqual(stored(), []);
  });

  test('a request without a file', async () => {
    for (const options of [{}, { body: {} }, { raw: new FormData() }]) {
      const res = await t.request('POST', '/upload', { as: user, ...options });
      assert.equal(res.status, 400);
    }
  });

  test('a broken upload', async () => {
    for (const [type, raw] of [
      ['multipart/form-data', 'no boundary'],
      ['multipart/form-data; boundary=x', '--x\r\nbroken'],
    ]) {
      const res = await t.request('POST', '/upload', {
        as: user,
        raw,
        headers: { 'Content-Type': type },
      });
      assert.equal(res.status, 400);
    }
    assert.deepEqual(stored(), []);
  });

  test('an upload without a login', async () => {
    assert.equal((await t.upload(null, PNG)).status, 401);
    assert.deepEqual(stored(), []);
  });
});

describe('files that were stored before the check existed', () => {
  test('are only opened when they are images', async () => {
    fs.writeFileSync(`${t.uploadDir}/old.html`, '<script>alert(1)</script>');
    fs.writeFileSync(`${t.uploadDir}/old.jpeg`, IMAGES.jpg);
    assert.equal((await t.open('/uploads/old.html')).status, 404);
    assert.equal((await t.open('/uploads/old.jpeg')).status, 200);
  });

  test('a missing file and a folder are "not found", as JSON', async () => {
    for (const path of ['/uploads/none.png', '/uploads/', '/uploads/..%2f']) {
      const res = await t.open(path);
      assert.equal(res.status, 404, path);
      assert.equal((await res.json()).status, 'fail');
    }
  });
});

describe('image addresses on a campaign', () => {
  const create = (fields) =>
    t.request('POST', '/campaign', { as: user, body: t.campaignBody(fields) });

  test('an uploaded image and gallery are kept as they are', async () => {
    const images = ['/uploads/2-b.png', '/uploads/3-c.webp'];
    const res = await create({ coverImage: '/uploads/1-a.jpg', images });
    assert.equal(res.status, 201);
    assert.equal(res.data.campaign.coverImage, '/uploads/1-a.jpg');
    assert.deepEqual(res.data.campaign.images, images);
  });

  test('anything that is not an image address is refused', async () => {
    for (const bad of [
      'hello',
      'javascript:alert(1)',
      'data:text/html,x',
      '/uploads/../config.env',
      '/uploads/page.html',
      '//evil.example/x.png',
    ]) {
      assert.equal((await create({ coverImage: bad })).status, 400, bad);
      assert.equal((await create({ images: [bad] })).status, 400, bad);
    }
  });

  describe('of other websites', () => {
    const OUTSIDE = [
      'https://example.com/a.png',
      'http://localhost:8080/uploads/1-a.png',
      'https://evil.example/uploads/1-a.png',
    ];
    const edit = ({ slug }, body) =>
      t.request('PATCH', `/campaign/${slug}`, { as: user, body });

    test('are refused for new campaigns', async () => {
      for (const image of OUTSIDE) {
        for (const fields of [{ coverImage: image }, { images: [image] }]) {
          const res = await create(fields);
          assert.equal(res.status, 400, image);
          assert.match(res.json.message, /uploaded image/);
        }
      }
    });

    test('and when a campaign changes', async () => {
      const campaign = await t.makeCampaign(user, {
        images: ['/uploads/1.png'],
      });
      for (const image of OUTSIDE) {
        for (const fields of [
          { coverImage: image },
          { images: ['/uploads/1.png', image] },
        ]) {
          const res = await edit(campaign, fields);
          assert.equal(res.status, 400, image);
          assert.match(res.json.message, /uploaded image/);
        }
      }
    });

    test('but older campaigns can still be edited, and keep theirs', async () => {
      const [cover, first, second] = OUTSIDE;
      const campaign = await t.makeCampaign(user);
      await t.Campaign.collection.updateOne(
        { _id: campaign._id },
        { $set: { coverImage: cover, images: [first, second] } },
      );
      const read = async () => {
        const { coverImage, images } = await t.Campaign.findById(campaign._id);
        return [coverImage, ...images];
      };

      // The form sends all of them each time
      const form = { coverImage: cover, images: [first, second] };
      const title = 'Another perfectly valid title';
      assert.equal((await edit(campaign, { ...form, title })).status, 200);
      assert.deepEqual(await read(), [cover, first, second]);

      // One is replaced by an upload, and then the order changes
      let images = [second, '/uploads/new.png'];
      assert.equal((await edit(campaign, { ...form, images })).status, 200);
      assert.deepEqual(await read(), [cover, second, '/uploads/new.png']);
      images = ['/uploads/new.png', second];
      assert.equal((await edit(campaign, { ...form, images })).status, 200);

      // One that is gone doesn't come back, and there are no others
      for (const image of [first, 'https://example.com/other.png']) {
        const res = await edit(campaign, { images: [second, image] });
        assert.equal(res.status, 400, image);
      }
      assert.deepEqual(await read(), [cover, '/uploads/new.png', second]);
    });

    test('the same for profile pictures', async () => {
      const person = await t.makeUser();
      const update = (body) =>
        t.request('PATCH', '/users/updateMe', { as: person, body });
      for (const image of OUTSIDE) {
        assert.equal((await update({ image })).status, 400, image);
      }
      assert.equal((await update({ image: '/uploads/me.png' })).status, 200);

      await t.User.collection.updateOne(
        { email: person.email },
        { $set: { image: OUTSIDE[0] } },
      );
      const res = await update({ image: OUTSIDE[0], name: 'New Name' });
      assert.equal(res.status, 200);
      assert.equal(res.data.user.name, 'New Name');
      assert.equal(res.data.user.image, OUTSIDE[0]);
    });
  });

  test('a gallery has at most 8 images', async () => {
    const images = (count) =>
      Array.from({ length: count }, (_, i) => `/uploads/${i}-x.png`);
    assert.equal((await create({ images: images(8) })).status, 201);
    const res = await create({ images: images(9) });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /8 images/);
  });
});
