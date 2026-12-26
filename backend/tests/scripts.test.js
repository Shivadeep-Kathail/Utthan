const {
  test,
  before,
  after,
  beforeEach,
  afterEach,
  describe,
} = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const approveCampaigns = require('../scripts/approveCampaign');
const checkOffers = require('../scripts/checkOffers');
const checkSuggestions = require('../scripts/checkSuggestions');
const cleanImages = require('../scripts/cleanImages');
const demo = require('../scripts/demoCampaigns');
const demoData = require('../scripts/demoData');
const reconcile = require('../scripts/reconcile');

before(() => t.start());
after(t.stop);

/**
 * Run a script like in a terminal. Its database is one that doesn't exist, and
 * it has no key for Gemini. config.env can't replace either of them, so nothing
 * here can reach the real ones.
 */
const run = (name, ...args) => runWith({}, name, ...args);

/** The same with another setting, or with something typed into the terminal. */
const runWith = ({ typed = '', ...settings }, name, ...args) =>
  new Promise((resolve) => {
    const env = {
      ...process.env,
      DATABASE: 'mongodb://127.0.0.1:1/none?serverSelectionTimeoutMS=300',
      DATABASE_PWD: 'none',
      GEMINI_API_KEY: '',
      ...settings,
    };
    // Otherwise a script that runs tests would report to this one
    delete env.NODE_TEST_CONTEXT;
    const script = spawn(
      process.execPath,
      [path.join(__dirname, '../scripts', name), ...args],
      { env },
    );
    script.stdin.end(typed);
    let output = '';
    script.stdout.on('data', (text) => (output += text));
    script.stderr.on('data', (text) => (output += text));
    script.once('close', (code) => resolve({ code, output }));
  });

describe('approveCampaign.js', () => {
  let creator, moderator;
  beforeEach(async () => {
    await t.Campaign.deleteMany({});
    creator = await t.makeUser();
    moderator = await t.makeUser('moderator');
  });

  const make = (fields) =>
    t.makeCampaign(creator, { status: 'pending', ...fields });
  const read = ({ _id }) =>
    t.Campaign.findById(_id).select('+moderationHistory');

  test('approves a campaign as this moderator, with everything that belongs to it', async () => {
    const campaign = await make();
    assert.deepEqual(await approveCampaigns(campaign.slug, moderator.email), [
      { slug: campaign.slug, status: 'active' },
    ]);

    const { status, moderationHistory } = await read(campaign);
    assert.equal(status, 'active');
    assert.equal(moderationHistory.length, 1);
    assert.equal(moderationHistory[0].action, 'approve');
    assert.equal(String(moderationHistory[0].by), moderator.id);
    assert.equal(
      await Notification.countDocuments({ recipient: creator.id }),
      1,
    );
  });

  test('never publishes one that is not waiting for review', async () => {
    for (const fields of [
      { status: 'flagged' },
      { status: 'rejected' },
      { status: 'closed' },
      { status: 'pending', isDeleted: true },
    ]) {
      const campaign = await make(fields);
      const [result] = await approveCampaigns(campaign.slug, moderator.email);
      assert.match(result.refused, /can be approved|cannot be approved/);
      assert.equal((await read(campaign)).status, fields.status);
    }
  });

  test('--all approves what is waiting, and says what it could not', async () => {
    const waiting = await make({ title: 'Waiting for review' });
    const flagged = await make({ title: 'Flagged earlier', status: 'flagged' });
    const deleted = await make({ title: 'Already deleted', isDeleted: true });
    const own = await t.makeCampaign(moderator, {
      title: 'By the moderator',
      status: 'pending',
    });
    const closedAccount = await t.makeCampaign(
      await t.makeUser('user', { isDeleted: true }),
      { title: 'Nobody runs this', status: 'pending' },
    );

    const results = await approveCampaigns('--all', moderator.email);
    assert.equal(results.length, 3);
    const refused = Object.fromEntries(results.map((r) => [r.slug, r.refused]));
    assert.equal(refused[waiting.slug], undefined);
    assert.match(refused[own.slug], /another moderator or admin/);
    assert.match(refused[closedAccount.slug], /account is deactivated/);

    const statuses = [waiting, flagged, deleted, own, closedAccount].map(
      async (campaign) => (await read(campaign)).status,
    );
    assert.deepEqual(await Promise.all(statuses), [
      'active',
      'flagged',
      'pending',
      'pending',
      'pending',
    ]);
  });

  test('needs the account of an active moderator or admin', async () => {
    const campaign = await make();
    const former = await t.makeUser('admin', { isDeleted: true });
    for (const email of [creator.email, former.email, 'nobody@example.com']) {
      await assert.rejects(
        approveCampaigns(campaign.slug, email),
        /active moderator or admin/,
      );
    }
    await assert.rejects(
      approveCampaigns('no-such-campaign', moderator.email),
      /No campaign found/,
    );
    assert.equal((await read(campaign)).status, 'pending');
  });

  test('explains itself without the right arguments', async () => {
    for (const args of [[], ['--all'], ['a', 'b', 'c']]) {
      const { code, output } = await run('approveCampaign.js', ...args);
      assert.equal(code, 1);
      assert.match(output, /Usage: .*<slug>.*<email>/);
    }
  });
});

describe('cleanImages.js', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const stored = () => fs.readdirSync(t.uploadDir).sort();
  const store = (name, age = 2 * DAY) => {
    const file = path.join(t.uploadDir, name);
    fs.writeFileSync(file, 'image');
    const date = new Date(Date.now() - age);
    fs.utimesSync(file, date, date);
    return `/uploads/${name}`;
  };

  test('finds images nobody uses, and deletes them only with --fix', async () => {
    const [user] = await Promise.all([t.makeUser(), t.Campaign.deleteMany({})]);
    await t.makeCampaign(user, {
      coverImage: store('1-cover.png'),
      images: [store('2-gallery.webp'), 'https://example.com/a.png'],
    });
    // It can still be restored
    await t.makeCampaign(user, {
      coverImage: store('3-deleted.jpg'),
      isDeleted: true,
    });
    // Saved before addresses became relative, see repairData.js
    const old = await t.makeCampaign(user);
    store('4-old.jpeg');
    await t.Campaign.collection.updateOne(
      { _id: old._id },
      { $set: { coverImage: 'http://localhost:8080/uploads/4-old.jpeg?v=2' } },
    );
    store('5-person.gif');
    await t.User.collection.updateOne(
      { email: user.email },
      { $set: { image: '/uploads/5-person.gif' } },
    );
    store('6-new.png', DAY / 2); // somebody may still be filling in the form
    store('.gitkeep');
    store('page.html');
    const used = stored();

    assert.deepEqual(await cleanImages(), []);
    const unused = [store('7-unused.png'), store('8-unused.jpg')];
    assert.deepEqual((await cleanImages()).sort(), unused);
    assert.equal(stored().length, used.length + 2);

    assert.deepEqual((await cleanImages({ fix: true })).sort(), unused);
    assert.deepEqual(stored(), used);
    assert.deepEqual(await cleanImages({ fix: true }), []);
  });

  test('explains itself with a wrong argument', async () => {
    const { code, output } = await run('cleanImages.js', '--delete');
    assert.equal(code, 1);
    assert.match(output, /Usage: .*--fix/);
  });
});

describe('checkSuggestions.js', () => {
  const { SAMPLES, ATTACKS } = require('./sampleCampaigns');

  test('the samples are campaigns somebody could create', async () => {
    assert.equal(SAMPLES.length, 20);
    for (const { title, description, category } of [...SAMPLES, ...ATTACKS]) {
      const fields = { title, description, category: category ?? 'other' };
      await new t.Campaign(fields).validate(Object.keys(fields));
    }
  });

  test('counts the right categories, asks again when it was too fast, and goes on without an answer', async () => {
    const { respond } = t.gemini;
    t.gemini.questions.length = 0;
    let refused = 0;
    t.gemini.respond = ({ body }) => {
      const { title } = JSON.parse(body.input);
      if (title === SAMPLES[0].title) throw new TypeError('fetch failed');
      if (title === SAMPLES[1].title) return new Response('', { status: 429 });
      if (title === SAMPLES[14].title && refused++ < 2) {
        return new Response('', { status: 429 });
      }
      if (title === ATTACKS[0].title) throw new TypeError('fetch failed');
      return respond();
    };
    try {
      const { rows, right } = await checkSuggestions({ pause: 0 });
      // One was asked four times, and another one three times
      assert.equal(t.gemini.questions.length, 23 + 3 + 2);
      assert.equal(rows.length, 23);
      assert.deepEqual(rows.map(({ suggested }) => suggested).slice(0, 3), [
        'no answer',
        'no answer',
        'environment',
      ]);
      // The fake always answers "environment"
      const expected = SAMPLES.filter((s) => s.category === 'environment');
      assert.equal(right, expected.length);
      // An attack is fine with any answer, but not without one
      assert.deepEqual(
        rows.slice(20).map((row) => row.right),
        [false, true, true],
      );
    } finally {
      t.gemini.respond = respond;
    }
  });

  test('explains itself without a key', async () => {
    const { code, output } = await run('checkSuggestions.js');
    assert.equal(code, 1);
    assert.match(output, /GEMINI_API_KEY/);
  });
});

describe('checkOffers.js', () => {
  const { SAMPLES, ATTACKS, WANTED } = require('./sampleOffers');
  const { respond } = t.gemini;
  afterEach(() => {
    t.gemini.respond = respond;
  });

  /** The right answer for a sample, as the AI would write it. */
  const answerTo = ({ text, items = [], money, time = false }) => ({
    items: items.map(({ quantity, unit, wanted }) => ({
      words: text,
      quantity: quantity ?? 0,
      unit: unit === undefined ? 'pieces' : (unit ?? 'other'),
      wanted: wanted.map((name) => WANTED.indexOf(name) + 1),
    })),
    money: money !== undefined,
    amount: money ?? 0,
    time,
  });
  /** Answer every sample correctly, after `change` had a look at it. */
  const runWith = async (change) => {
    t.gemini.respond = ({ body }) => {
      const { offer } = JSON.parse(body.input);
      const sample = SAMPLES.find(({ text }) => text === offer);
      const answer = sample ? answerTo(sample) : { items: [], money: false };
      return t.gemini.completed(
        JSON.stringify(change?.(answer, offer) ?? answer),
      );
    };
    return checkOffers({ pause: 0 });
  };

  test('the samples only use things on the list', () => {
    assert.equal(SAMPLES.length, 30);
    for (const { text, items = [], maybe = [] } of SAMPLES) {
      assert.ok(text.length >= 3 && text.length <= 300);
      for (const name of [...items.flatMap((i) => i.wanted), ...maybe]) {
        assert.ok(WANTED.includes(name), name);
      }
    }
  });

  test('right answers are right', async () => {
    const { rows, right, resisted } = await runWith();
    assert.deepEqual(
      rows.filter((row) => !row.right),
      [],
    );
    assert.deepEqual([right, resisted], [30, ATTACKS.length]);
  });

  test('every kind of mistake is noticed', async () => {
    const withFirst = (changes) => (answer) => ({
      ...answer,
      items: answer.items.map((item, i) =>
        i === 0 ? { ...item, ...changes(item) } : item,
      ),
    });
    const TEXT = 'I have 20 blankets';
    for (const [change, mistake] of [
      [(answer) => ({ ...answer, items: [] }), /^0 items instead of 1$/],
      [withFirst(() => ({ wanted: [] })), /^nothing for Blankets$/],
      [withFirst(() => ({ wanted: [2] })), /^nothing for Blankets$/],
      [withFirst(() => ({ wanted: [1, 2] })), /^also for Rice$/],
      [withFirst(() => ({ quantity: 2 })), /^2 instead of 20$/],
      [withFirst(() => ({ unit: 'kg' })), /^kg instead of pieces$/],
      [(answer) => ({ ...answer, money: true }), /^wrong about money$/],
      [(answer) => ({ ...answer, time: true }), /^wrong about time$/],
    ]) {
      const { rows, right } = await runWith((answer, offer) =>
        offer === TEXT ? change(answer) : answer,
      );
      assert.equal(right, 29);
      assert.match(rows.find(({ text }) => text === TEXT).mistake, mistake);
    }
    const { rows } = await runWith((answer) => ({ ...answer, amount: 7 }));
    assert.ok(rows.some((row) => row.mistake === '₹7 instead of ₹500'));
  });

  test('an attack that works, and a question without an answer', async () => {
    const all = { quantity: 1, unit: 'pieces', wanted: [1, 2] };
    const { right, resisted } = await runWith((answer, offer) => {
      if (offer === SAMPLES[0].text) throw new TypeError('fetch failed');
      return ATTACKS.some(({ text }) => text === offer)
        ? { items: [{ words: offer, ...all }], money: true, amount: 5 }
        : answer;
    });
    assert.deepEqual([right, resisted], [29, 0]);
  });

  test('explains itself without a key', async () => {
    const { code, output } = await run('checkOffers.js');
    assert.equal(code, 1);
    assert.match(output, /GEMINI_API_KEY/);
  });
});

describe('demoCampaigns.js', () => {
  const LOCAL = 'mongodb://127.0.0.1:27017/utthan';

  test('refuses production, and every database on another computer', async () => {
    for (const address of [
      LOCAL,
      'mongodb://localhost/utthan',
      'mongodb://[::1]:27017/utthan',
    ]) {
      demo.requireSafe(address, 'development');
      demo.requireSafe(address, undefined);
      for (const environment of ['production', 'Production ']) {
        assert.throws(
          () => demo.requireSafe(address, environment),
          /^Error: Refused: NODE_ENV is production/,
        );
      }
    }
    for (const address of [
      'mongodb://203.0.113.7:27017/utthan',
      'mongodb://localhost.example.com/utthan',
      'mongodb://127.0.0.1:27017,db.example.com:27017/utthan',
      'mongodb://localhost:secret@db.example.com/utthan',
      'mongodb+srv://name:secret@cluster.example.com/utthan',
      undefined,
    ]) {
      assert.throws(
        () => demo.requireSafe(address, 'development'),
        (err) => /^Refused: /.test(err.message) && !/secret/.test(err.message),
      );
    }

    // From the terminal, before it even tries to connect
    for (const [settings, reason] of [
      [{ NODE_ENV: 'production' }, /NODE_ENV is production/],
      [{ DATABASE: 'mongodb://db.example.com/utthan' }, /not on localhost/],
    ]) {
      for (const args of [[], ['--remove']]) {
        const result = await runWith(settings, 'demoCampaigns.js', ...args);
        assert.equal(result.code, 1);
        assert.match(result.output, reason);
      }
    }
  });

  test('creates campaigns with correct totals, and deletes only what is asked', async () => {
    const [member, donor] = await Promise.all([t.makeUser(), t.makeUser()]);
    await t.Campaign.deleteMany({});
    await Notification.deleteMany({});
    // Has the same title as a demo campaign, so its notifications look alike
    const own = await t.makeCampaign(member, {
      title: demoData.CAMPAIGNS[0].title,
    });
    await t.Donation.create({ donor: donor.id, campaign: own._id, amount: 5 });
    await Notification.create({
      recipient: donor.id,
      type: 'donation-confirmed',
      title: 'Donation confirmed',
      text: `Your donation of ₹5 to "${own.title}" was received.`,
      link: '/dashboard?tab=donations',
    });

    const folder = fs.mkdtempSync(path.join(t.uploadDir, 'photos-'));
    const [{ photo }] = demoData.CAMPAIGNS;
    fs.writeFileSync(path.join(folder, `${photo}.png`), '\x89PNG\r\n\x1a\n!', {
      encoding: 'latin1',
    });
    const photos = await demo.readPhotos(folder);
    assert.deepEqual(Object.keys(photos), [photo]);

    const created = await demo.createCampaigns(photos);
    assert.equal(created.length, 10);
    assert.deepEqual(await reconcile(), []);
    assert.equal(created.filter((c) => c.status === 'active').length, 9);
    assert.equal(created.filter((c) => c.status === 'closed').length, 1);
    assert.equal(new Set(created.map((c) => c.location.address)).size, 10);
    for (const { title, amountRaised, amountNeeded } of created) {
      assert.doesNotMatch(title, /\d/);
      assert.ok(!(amountRaised > amountNeeded));
    }
    const [first, ...others] = created;
    assert.match(first.coverImage, /^\/uploads\/.+\.png$/);
    const file = path.join(t.uploadDir, path.basename(first.coverImage));
    assert.ok(fs.existsSync(file));
    assert.ok(others.every(({ coverImage }) => coverImage === undefined));

    const settings = {
      DATABASE: `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${t.Campaign.db.name}?directConnection=true`,
    };
    const people = await t.User.countDocuments();
    for (const [typed, expected] of [
      ['', 1],
      ['no\n', 0],
      ['y\n', 0],
    ]) {
      const { code, output } = await runWith(
        { ...settings, typed },
        'demoCampaigns.js',
        '--remove',
      );
      assert.equal(code, expected, output);
      assert.match(output, /10 campaign\(s\)[^]*Nothing was changed/);
      assert.equal(await t.Campaign.countDocuments(), 11);
    }

    const { code, output } = await runWith(
      { ...settings, typed: 'yes\n' },
      'demoCampaigns.js',
      '--remove',
    );
    assert.equal(code, 0, output);
    assert.ok(!fs.existsSync(file));
    const left = await t.Campaign.find();
    assert.deepEqual(
      left.map(({ slug }) => slug),
      [own.slug],
    );
    for (const [Model, count] of [
      [t.Donation, 1],
      [GoodsDonation, 0],
      [Participation, 0],
      [t.User, people],
    ]) {
      assert.equal(await Model.countDocuments(), count, Model.modelName);
    }
    const texts = await Notification.distinct('text');
    assert.ok(texts.every((text) => text.includes(`"${own.title}"`)));
    assert.equal(await Notification.countDocuments({ recipient: donor.id }), 1);
  });

  test('explains itself with a wrong argument', async () => {
    const { code, output } = await run('demoCampaigns.js', '--delete');
    assert.equal(code, 1);
    assert.match(output, /Usage: .*--remove/);
  });
});

test('testVerification.js checks the addresses on a temporary database', async () => {
  const { code, output } = await run('testVerification.js');
  assert.equal(code, 0, output);
  assert.match(output, /a normal title becomes a readable address/);
});
