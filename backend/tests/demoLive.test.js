/**
 * `demoCampaigns.js --live`: the one run that fills the live site. Here it has
 * the temporary database, made-up settings, and photos of a few bytes.
 * scripts.test.js has the same script on your own computer.
 */
const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const t = require('./helpers');
const productionSettings = require('./productionSettings');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const demo = require('../scripts/demoCampaigns');
const reconcile = require('../scripts/reconcile');
const { asksFor } = require('../utils/needs');
const demoData = require('../scripts/demoData');

const { CAMPAIGNS } = demoData;
const SCRIPT = path.join(__dirname, '../scripts/demoCampaigns.js');
const DEMO_PASSWORD = 'made-up-password-of-all-demo-accounts';
const PNG = '\x89PNG\r\n\x1a\n!';
const MODELS = [
  t.User,
  t.Campaign,
  t.Donation,
  GoodsDonation,
  Participation,
  Notification,
];
const getRuns = () => t.mongoose.connection.collection('demoruns');

let photoFolder;
before(async () => {
  await t.start();
  photoFolder = fs.mkdtempSync(path.join(t.uploadDir, 'photos-'));
  for (const { photo } of CAMPAIGNS) {
    fs.writeFileSync(path.join(photoFolder, `${photo}.png`), PNG, 'latin1');
  }
});
after(t.stop);

beforeEach(async () => {
  for (const Model of MODELS) await Model.deleteMany({});
  await getRuns().deleteMany({});
});

/** Complete for production, but everything in them is on this computer. */
const liveSettings = (changes) =>
  productionSettings({
    DATABASE: `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${t.Campaign.db.name}?directConnection=true`,
    CLOUDINARY_CLOUD_NAME: '',
    CLOUDINARY_API_KEY: '',
    CLOUDINARY_API_SECRET: '',
    CLOUDINARY_FOLDER: '',
    UPLOAD_DIR: t.uploadDir,
    DEMO_PASSWORD,
    ...changes,
  });

// The same as from the terminal, but with the photos from above. Hashing is
// slow on purpose, and this makes it quick like in helpers.js
const WITH_PHOTOS = `
  const bcrypt = require('bcryptjs');
  const { hash } = bcrypt;
  bcrypt.hash = (password) => hash(password, 4);
  const { finish, runLive } = require(${JSON.stringify(SCRIPT)});
  finish(runLive(process.env, process.env.PHOTO_FOLDER));
`;

/** Code that does this as soon as the script says `text`. */
const onceItSays = (text, code) => `
  const { log } = console;
  console.log = (line) => {
    log(line);
    if (line.includes(${JSON.stringify(text)})) { ${code} }
  };
`;

/** Run a program with these settings. */
const runProgram = (args, settings) =>
  new Promise((resolve) => {
    const program = spawn(process.execPath, args, {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, ...settings },
    });
    let output = '';
    program.stdout.on('data', (text) => (output += text));
    program.stderr.on('data', (text) => (output += text));
    program.once('close', (code) => {
      for (const [name, value] of Object.entries(settings)) {
        const isSecret = /PWD|PASSWORD|SECRET|API_KEY/.test(name) && value;
        assert.ok(!isSecret || !output.includes(value), `${name} is shown`);
      }
      resolve({ code, output });
    });
  });

const runLive = (changes, { folder = photoFolder, first = '' } = {}) =>
  runProgram(['-e', first + WITH_PHOTOS], {
    ...liveSettings(changes),
    PHOTO_FOLDER: folder,
  });

/** Everything in the database, to see whether anything has changed. */
const readAll = async () =>
  JSON.stringify(
    await Promise.all(
      MODELS.map((Model) => Model.collection.find().sort('_id').toArray()),
    ),
  );

const count = (Model) => Model.countDocuments();
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** All campaigns are there once, with exactly the gifts in demoData.js. */
const expectComplete = async () => {
  const campaigns = await t.Campaign.find();
  assert.deepEqual(
    campaigns.map(({ title }) => title).sort(),
    CAMPAIGNS.map(({ title }) => title).sort(),
  );
  for (const wanted of CAMPAIGNS) {
    const { _id, ...campaign } = campaigns
      .find(({ title }) => title === wanted.title)
      .toObject();
    const {
      donations = [],
      collected = [],
      promised = [],
      joined = 0,
    } = wanted;
    const ofIt = { campaign: _id };
    assert.equal(campaign.amountRaised, sum(donations), wanted.title);
    assert.equal(campaign.participantCount, joined, wanted.title);
    for (const { name, received } of campaign.items) {
      assert.equal(
        received,
        sum(collected.map((items) => items[name] ?? 0)),
        `${wanted.title}: ${name}`,
      );
    }
    for (const [Model, filter, number] of [
      [t.Donation, { status: 'captured' }, donations.length],
      [t.Donation, {}, donations.length],
      [GoodsDonation, { status: 'collected' }, collected.length],
      [GoodsDonation, { status: 'pledged' }, promised.length],
      [GoodsDonation, {}, collected.length + promised.length],
      [Participation, {}, joined],
    ]) {
      assert.equal(
        await Model.countDocuments({ ...ofIt, ...filter }),
        number,
        `${wanted.title}: ${Model.modelName}`,
      );
    }
    const file = path.join(t.uploadDir, path.basename(campaign.coverImage));
    assert.ok(fs.existsSync(file), wanted.title);
  }
  assert.equal(new Set(campaigns.map((c) => c.coverImage)).size, 18);
  assert.equal(await count(t.User), demoData.PEOPLE.length + 1);
  assert.deepEqual(await reconcile(), []);
};

describe('before it changes anything', () => {
  const expectRefusal = async ({ code, output }, ...reasons) => {
    assert.equal(code, 1, output);
    assert.match(output, /nothing was changed/i);
    for (const reason of reasons) assert.match(output, reason);
    for (const Model of MODELS) assert.equal(await count(Model), 0);
    assert.equal(await getRuns().countDocuments(), 0);
  };

  test('only runs on the live site, and never together with --remove', async () => {
    for (const NODE_ENV of ['development', '', 'Production ']) {
      await expectRefusal(
        await runProgram([SCRIPT, '--live'], liveSettings({ NODE_ENV })),
        /--live is only for the live site/,
      );
    }
    for (const args of [
      ['--live', '--remove'],
      ['--remove', '--live'],
      ['--Live'],
    ]) {
      const { code, output } = await runProgram(
        [SCRIPT, ...args],
        liveSettings(),
      );
      assert.equal(code, 1);
      assert.match(output, /^Usage: /);
    }
    // And without --live, it stays away from the live site
    for (const args of [[], ['--remove']]) {
      await expectRefusal(
        await runProgram([SCRIPT, ...args], liveSettings()),
        /NODE_ENV is production/,
      );
    }
  });

  test('each missing setting stops it', async () => {
    for (const name of [
      'DATABASE',
      'FRONTEND_URL',
      'JWT_SECRET_KEY',
      'RAZORPAY_KEY_SECRET',
      'EMAIL_FROM',
      // Without them, the photos would be lost at the next restart
      'UPLOAD_DIR',
    ]) {
      await expectRefusal(
        await runLive({ [name]: '' }),
        name === 'UPLOAD_DIR'
          ? /Missing setting: CLOUDINARY_CLOUD_NAME/
          : new RegExp(`Missing setting: ${name}$`, 'm'),
      );
    }
  });

  test('a missing, short or public DEMO_PASSWORD stops it', async () => {
    for (const [password, reason] of [
      ['', /Missing setting: DEMO_PASSWORD/],
      ['   ', /Missing setting: DEMO_PASSWORD/],
      ['only-15-letters', /DEMO_PASSWORD is too short/],
      [demoData.PASSWORD, /DEMO_PASSWORD is the public one/],
      ['x'.repeat(73), /DEMO_PASSWORD is too long/],
    ]) {
      await expectRefusal(await runLive({ DEMO_PASSWORD: password }), reason);
    }
  });

  test('a missing photo stops it, and everything that is missing is shown at once', async () => {
    const folder = fs.mkdtempSync(path.join(t.uploadDir, 'some-photos-'));
    const [first, second, ...others] = CAMPAIGNS;
    for (const { photo } of [second, ...others]) {
      fs.writeFileSync(path.join(folder, `${photo}.png`), PNG, 'latin1');
    }
    const missing = new RegExp(`Missing photo: .*${first.photo}`);
    await expectRefusal(await runLive({}, { folder }), missing);

    fs.writeFileSync(path.join(folder, `${first.photo}.png`), '<html>');
    await expectRefusal(await runLive({}, { folder }), /is not a photo/);

    fs.rmSync(path.join(folder, `${first.photo}.png`));
    fs.rmSync(path.join(folder, `${second.photo}.png`));
    await expectRefusal(
      await runLive({ JWT_EXPIRY: '', DEMO_PASSWORD: '' }, { folder }),
      /Missing setting: JWT_EXPIRY/,
      /Missing setting: DEMO_PASSWORD/,
      missing,
      new RegExp(`Missing photo: .*${second.photo}`),
    );
  });

  test('a stranger with the address of a demo account stops it', async () => {
    // The addresses are public, and nobody has to confirm theirs
    const [name] = demoData.PEOPLE;
    const email = `${name.toLowerCase().replace(' ', '.')}${demoData.EMAIL_END}`;
    await t.User.create({
      name: 'Stranger',
      email,
      password: DEMO_PASSWORD,
      passwordConfirm: DEMO_PASSWORD,
    });
    const before = await readAll();
    const { code, output } = await runLive();
    assert.equal(code, 1);
    assert.ok(output.includes(email), output);
    assert.match(output, /nothing was changed/i);
    assert.equal(await readAll(), before);
  });
});

describe('on the live site', () => {
  test('creates everything with the new password, and only once', async () => {
    const member = await t.makeUser();
    const own = await t.makeCampaign(member);
    const first = await runLive();
    assert.equal(first.code, 0, first.output);
    assert.match(first.output, /DEMO_PASSWORD/); // that it can go now
    // What was there before is still there
    assert.ok(await t.Campaign.findByIdAndDelete(own._id));
    assert.ok(await t.User.findByIdAndDelete(member.id));
    await expectComplete();

    for (const { email } of await t.User.find()) {
      assert.equal((await t.login(email, DEMO_PASSWORD)).status, 200, email);
      assert.equal((await t.login(email, demoData.PASSWORD)).status, 401);
    }

    // The server starts again after every sleep, maybe still with this command.
    // By then, somebody may have deleted one
    await t.Campaign.deleteOne({ title: CAMPAIGNS[3].title });
    const before = await readAll();
    for (const changes of [{}, { DEMO_PASSWORD: '' }]) {
      const { code, output } = await runLive(changes);
      assert.equal(code, 0, output);
      assert.match(output, /already .*nothing was changed/is);
      assert.equal(await readAll(), before);
    }
  });

  test('goes on after it was killed, and creates nothing twice', async () => {
    for (const title of [CAMPAIGNS[1].title, CAMPAIGNS[5].title]) {
      const { code, output } = await runLive(
        {},
        { first: onceItSays(title, "process.kill(process.pid, 'SIGKILL')") },
      );
      assert.equal(code, null, output);
      assert.ok((await count(t.Campaign)) < CAMPAIGNS.length);
      assert.equal(await getRuns().countDocuments(), 0);
    }

    // Otherwise some of the accounts would have another password than the rest
    const before = await readAll();
    const other = await runLive({ DEMO_PASSWORD: `another-${DEMO_PASSWORD}` });
    assert.equal(other.code, 1);
    assert.match(other.output, /DEMO_PASSWORD is not the one .*first/s);
    assert.equal(await readAll(), before);

    const { code, output } = await runLive();
    assert.equal(code, 0, output);
    await expectComplete();
  });

  test('says how to go on when something breaks', async () => {
    // A file instead of the folder, so that no more photos can be saved
    const uploads = path.join(t.uploadDir, 'full');
    const { code, output } = await runLive(
      { UPLOAD_DIR: uploads },
      {
        first: onceItSays(
          CAMPAIGNS[1].title,
          `const fs = require('fs');
           fs.rmSync(process.env.UPLOAD_DIR, { recursive: true });
           fs.writeFileSync(process.env.UPLOAD_DIR, '');`,
        ),
      },
    );
    assert.equal(code, 1, output);
    assert.match(output, /Stopped halfway: 2 of 18 campaigns are complete/);
    assert.match(output, /same start command and the same DEMO_PASSWORD/);
    assert.match(output, /nothing twice/);
  });

  test('goes on after any of its steps failed', async (context) => {
    const photos = await demo.readPhotos(photoFolder);
    const { prototype } = t.mongoose.mongo.Collection;
    let writesLeft = Infinity;
    for (const name of [
      'insertOne',
      'insertMany',
      'updateOne',
      'findOneAndUpdate',
    ]) {
      const original = prototype[name];
      context.mock.method(prototype, name, function (...args) {
        // A notification that fails is only logged, so it stops nothing
        if (this.collectionName !== 'notifications') {
          writesLeft -= 1;
          if (writesLeft === -1) return Promise.reject(new Error('It broke'));
        }
        return original.apply(this, args);
      });
    }

    let stops = 0;
    for (let isComplete = false; !isComplete;) {
      // Further each time, so that in the end it stopped at every kind of step
      writesLeft = stops;
      try {
        await demo.createCampaigns(photos, { password: DEMO_PASSWORD });
        isComplete = true;
      } catch (err) {
        assert.equal(err.message, 'It broke');
        stops += 1;
        assert.ok(stops < 200, 'It never gets to the end');
      }
    }
    assert.ok(stops > 20, `It only stopped ${stops} times`);
    await expectComplete();
  });

  test('leaves a campaign alone that was closed or hidden in the meantime', async () => {
    const photos = await demo.readPhotos(photoFolder);
    await demo.createCampaigns(photos, { password: DEMO_PASSWORD });
    const [closed, flagged, deleted] = CAMPAIGNS.filter(
      ({ collected }) => collected?.length > 1,
    );
    await t.Campaign.updateOne({ title: closed.title }, { status: 'closed' });
    await t.Campaign.updateOne({ title: flagged.title }, { status: 'flagged' });
    await t.Campaign.updateOne({ title: deleted.title }, { isDeleted: true });
    await GoodsDonation.deleteMany({});
    const before = (await t.Campaign.find()).map(({ status }) => status);

    await demo.createCampaigns(photos, { password: DEMO_PASSWORD });
    for (const { title } of [closed, flagged, deleted]) {
      const { _id } = await t.Campaign.findOne({ title });
      assert.equal(await GoodsDonation.countDocuments({ campaign: _id }), 0);
    }
    const now = (await t.Campaign.find()).map(({ status }) => status);
    assert.deepEqual(now, before);
  });
});

describe('the made-up campaigns', () => {
  const isOpen = ({ title }) => title !== 'Raincoats for the walk to school'; // has everything it needs

  test('each has its photo in the folder, and the guide says where it is from', async () => {
    const photos = await demo.readPhotos();
    const guide = fs.readFileSync(
      path.join(__dirname, '../scripts/demo-photos/README.md'),
      'utf8',
    );
    for (const { photo, title } of CAMPAIGNS) {
      assert.ok(photos[photo], `No photo for ${title}`);
      const row = guide
        .split('\n')
        .find((line) => line.startsWith(`| \`${photo}.jpg\``));
      assert.ok(row?.includes(title), `${photo}.jpg is not in the guide`);
      assert.match(row, /https:\/\/www\.pexels\.com\/photo\//);
    }
    const all = Object.values(photos).map(({ buffer }) =>
      buffer.toString('hex'),
    );
    assert.equal(new Set(all).size, CAMPAIGNS.length, 'A photo is there twice');
  });

  test('a few pledges, donations or people never fill one', () => {
    for (const wanted of CAMPAIGNS.filter(isOpen)) {
      const { title, items = [], donations = [], joined = 0 } = wanted;
      const pledges = [...(wanted.collected ?? []), ...(wanted.promised ?? [])];
      for (const { name, needed } of items) {
        const taken = sum(pledges.map((pledge) => pledge[name] ?? 0));
        assert.ok(needed - taken >= 100, `${title}: ${name}`);
      }
      if (asksFor(wanted, 'money')) {
        assert.ok(wanted.amountNeeded - sum(donations) >= 100_000, title);
      }
      if (asksFor(wanted, 'people')) {
        assert.ok(wanted.participantGoal - joined >= 30, title);
      }
    }
  });

  test('goods are needed in 12 cities, each at a place of its own', () => {
    const cities = CAMPAIGNS.filter(isOpen)
      .filter((wanted) => asksFor(wanted, 'goods'))
      .map(({ city }) => city.split(', ').at(-2));
    assert.deepEqual([...new Set(cities)].sort(), [
      'Ahmedabad',
      'Bengaluru',
      'Chennai',
      'Hyderabad',
      'Kochi',
      'Kolkata',
      'Lucknow',
      'Mumbai',
      'Nagpur',
      'New Delhi',
      'Pune',
      'Visakhapatnam',
    ]);
    // Two markers at the same point would look like one
    const places = CAMPAIGNS.map(({ coordinates }) => coordinates.join());
    assert.equal(new Set(places).size, CAMPAIGNS.length);
  });

  test('events are two to six months ahead, whenever it runs, and end weeks apart', () => {
    const events = CAMPAIGNS.filter(({ event }) => event);
    assert.ok(events.length >= 4);
    const addMonths = (date, months) => {
      const later = new Date(date);
      later.setUTCMonth(later.getUTCMonth() + months);
      return later;
    };
    for (let day = 0; day < 365; day += 1) {
      const now = new Date(Date.UTC(2027, 0, 1 + day, 12));
      const ends = events.map(({ title, event }) => {
        const { eventStart, eventEnd } = demo.readEvent(event, now);
        assert.ok(eventStart >= addMonths(now, 2), `${title}, ${now}`);
        assert.ok(eventEnd <= addMonths(now, 6), `${title}, ${now}`);
        return eventEnd;
      });
      ends.sort((a, b) => a - b);
      ends.slice(1).forEach((end, i) => {
        assert.ok(end - ends[i] > 21 * 24 * 60 * 60 * 1000, String(now));
      });
    }
  });
});
