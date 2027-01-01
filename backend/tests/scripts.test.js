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
const mongoose = require('mongoose');
const t = require('./helpers');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const addCollectedDates = require('../scripts/addCollectedDates');
const addEventDates = require('../scripts/addEventDates');
const approveCampaigns = require('../scripts/approveCampaign');
const checkOffers = require('../scripts/checkOffers');
const checkSuggestions = require('../scripts/checkSuggestions');
const cleanImages = require('../scripts/cleanImages');
const demo = require('../scripts/demoCampaigns');
const demoData = require('../scripts/demoData');
const reconcile = require('../scripts/reconcile');
const setOriginalLocations = require('../scripts/setOriginalLocations');
const event = require('../utils/eventTime');
const { atTime } = require('../utils/indiaTime');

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
    const { _id } = await t.makeCampaign(user, {
      coverImage: store('1-cover.png'),
    });
    // From before only our own images were accepted
    const images = [store('2-gallery.webp'), 'https://example.com/a.png'];
    await t.Campaign.collection.updateOne({ _id }, { $set: { images } });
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

  test('says where it looks, and a folder of Cloudinary is none of it', async () => {
    const unused = store('9-unused.png');
    const lines = [];
    const say = (line) => lines.push(line);
    assert.deepEqual(await cleanImages({ say }), [unused]);
    assert.equal(lines[0], `Folder: ${t.uploadDir} on this computer`);
    assert.match(lines[1], /^Database: test_/);
    assert.match(lines.at(-1), /^Nothing was deleted\..* with --fix$/);

    // In the terminal it is the same, line by line
    const { name } = mongoose.connection;
    const DATABASE = `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${name}?directConnection=true`;
    const { code, output } = await runWith({ DATABASE }, 'cleanImages.js');
    assert.equal(code, 0, output);
    assert.deepEqual(output.trim().split('\n'), lines);

    await assert.rejects(
      cleanImages({ fix: true, folder: 'utthan-live' }),
      /not in Cloudinary/,
    );
    assert.ok(stored().includes('9-unused.png'));
  });
});

describe('setOriginalLocations.js', () => {
  const HISTORY_SINCE = new Date('2026-12-25T00:00:00+05:30');
  const HERE = t.campaignBody().location.coordinates;
  const MUMBAI = [72.8777, 19.076];
  const PERSON = new mongoose.Types.ObjectId();
  let creator, moderator, admin;

  before(async () => {
    [creator, moderator, admin] = await Promise.all([
      t.makeUser(),
      t.makeUser('moderator'),
      t.makeUser('admin'),
    ]);
  });
  beforeEach(() => t.Campaign.collection.deleteMany({}));

  /** One the way it looked before its original place was kept. */
  const makeOld = async (status, history = [], fields = {}) => {
    const campaign = await t.makeCampaign(creator, { status });
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      {
        $set: {
          createdAt: new Date(HISTORY_SINCE.getTime() + 1000),
          moderationHistory: history,
          ...fields,
        },
        $unset: { originalLocation: '' },
      },
    );
    return campaign;
  };
  const entry = (action, from, to, changed) => ({
    action,
    from,
    to,
    changed,
    by: PERSON,
    at: new Date('2026-12-26T10:00:00Z'),
  });
  const read = ({ _id }) => t.Campaign.collection.findOne({ _id });
  const names = (rows) => rows.map(({ campaign }) => campaign).sort();
  const slugs = (campaigns) => campaigns.map(({ slug }) => slug).sort();

  const APPROVED = entry('approve', 'pending', 'active');
  const EDITED = entry('edit', 'active', 'pending', ['title']);

  test('takes the place of campaigns that were approved, and only with --fix', async () => {
    const approved = [
      await makeOld('active', [APPROVED]),
      await makeOld('flagged', [APPROVED, entry('flag', 'active', 'flagged')]),
      await makeOld('closed'),
      await makeOld('pending', [APPROVED, EDITED]),
      await makeOld('rejected', [
        APPROVED,
        EDITED,
        entry('reject', 'pending', 'rejected'),
      ]),
    ];
    const others = [
      await makeOld('pending'),
      await makeOld('rejected', [entry('reject', 'pending', 'rejected')]),
    ];
    const all = [...approved, ...others];
    const old = await Promise.all(all.map(read));

    const report = await setOriginalLocations();
    assert.deepEqual(names(report.unmoved), slugs(approved));
    assert.deepEqual([report.moved, report.unknown], [[], []]);
    assert.deepEqual(await Promise.all(all.map(read)), old);

    assert.deepEqual(await setOriginalLocations({ fix: true }), report);
    // Nothing else changes, also not the time of the last change
    const expected = old.map((campaign, i) =>
      i < approved.length ? { ...campaign, originalLocation: HERE } : campaign,
    );
    assert.deepEqual(await Promise.all(all.map(read)), expected);

    const again = { unmoved: [], moved: [], unknown: [] };
    assert.deepEqual(await setOriginalLocations({ fix: true }), again);
  });

  test('keeps an original place that is already there', async () => {
    const campaign = await t.makeCampaign(creator, {
      originalLocation: MUMBAI,
    });
    await setOriginalLocations({ fix: true });
    assert.deepEqual((await read(campaign)).originalLocation, MUMBAI);
  });

  test('a deleted campaign has the limit after it is restored', async () => {
    const isDeleted = { isDeleted: true };
    const live = await makeOld('active', [APPROVED], isDeleted);
    const waiting = await makeOld('pending', [APPROVED, EDITED], isDeleted);
    const { unmoved } = await setOriginalLocations({ fix: true });
    assert.deepEqual(unmoved.map(({ status }) => status).sort(), [
      'deleted, was active',
      'deleted, was pending',
    ]);

    for (const campaign of [live, waiting]) {
      const path = `/admin/campaigns/${campaign._id}/restore`;
      const restored = await t.request('PATCH', path, { as: admin });
      assert.equal(restored.status, 200, restored.text);
      const move = (coordinates) =>
        t.request('PATCH', `/campaign/${campaign.slug}`, {
          as: creator,
          body: { location: { coordinates, address: 'Somewhere else' } },
        });
      const far = await move(MUMBAI);
      assert.equal(far.status, 422, far.text);
      assert.equal((await move([79.07, 21.09])).status, 200);
    }
  });

  test('finds one that was restored before the script ran', async () => {
    const campaign = await makeOld('pending', [
      APPROVED,
      entry('delete', 'active', 'deleted'),
      entry('restore', 'deleted', 'pending'),
    ]);
    const { unmoved } = await setOriginalLocations();
    assert.deepEqual(names(unmoved), [campaign.slug]);
    assert.equal(unmoved[0]['moves not recorded'], 'while waiting again');
  });

  test('lists those separately whose place was changed', async () => {
    const still = await makeOld('active', [
      APPROVED,
      entry('edit', 'active', 'active', ['payoutDetails']),
    ]);
    const moved = await makeOld('active', [
      APPROVED,
      entry('edit', 'active', 'active', ['title', 'location']),
    ]);
    const again = await makeOld('pending', [
      APPROVED,
      EDITED,
      entry('reject', 'pending', 'rejected'),
      entry('resubmit', 'rejected', 'pending', ['location']),
    ]);
    // The first entries of the history don't say what was changed
    const maybe = await makeOld('active', [
      APPROVED,
      entry('edit', 'active', 'active'),
    ]);

    for (const fix of [false, true]) {
      const report = await setOriginalLocations({ fix });
      assert.deepEqual(names(report.unmoved), [still.slug]);
      const days = report.moved.map((row) => [row.campaign, row.moved]);
      assert.deepEqual(Object.fromEntries(days), {
        [moved.slug]: '2026-12-26',
        [again.slug]: '2026-12-26',
        [maybe.slug]: '2026-12-26 (maybe)',
      });
    }
    for (const campaign of [still, moved, again, maybe]) {
      assert.deepEqual((await read(campaign)).originalLocation, HERE);
    }
  });

  test('leaves those alone that nobody can tell about, and they get it at the next approval', async () => {
    const createdAt = new Date(HISTORY_SINCE.getTime() - 1000);
    const waiting = await makeOld('pending', [], { createdAt });
    const live = await makeOld('active', [], { createdAt });

    const report = await setOriginalLocations({ fix: true });
    assert.deepEqual(names(report.unknown), [waiting.slug]);
    assert.deepEqual(names(report.unmoved), [live.slug]);
    assert.equal(report.unmoved[0]['moves not recorded'], 'before 25 Dec 2026');
    assert.equal((await read(waiting)).originalLocation, undefined);

    const path = `/admin/campaigns/${waiting._id}/approve`;
    const approved = await t.request('PATCH', path, { as: moderator });
    assert.equal(approved.status, 200, approved.text);
    assert.deepEqual((await read(waiting)).originalLocation, HERE);
  });

  test('explains itself with a wrong argument', async () => {
    for (const args of [['--delete'], ['--fix', 'more']]) {
      const { code, output } = await run('setOriginalLocations.js', ...args);
      assert.equal(code, 1);
      assert.match(output, /Usage: .*--fix/);
    }
  });

  test('prints the lists in a terminal', async () => {
    const moved = await makeOld('active', [
      APPROVED,
      entry('edit', 'active', 'active', ['location']),
    ]);
    const DATABASE = `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${t.Campaign.db.name}?directConnection=true`;
    const report = (...args) =>
      runWith({ DATABASE }, 'setOriginalLocations.js', ...args);

    const { code, output } = await report();
    assert.equal(code, 0, output);
    assert.match(output, /CHECK THESE/);
    assert.ok(output.includes(moved.slug));
    assert.match(output, /1 campaign\(s\) need .* Nothing was changed/);
    assert.equal((await read(moved)).originalLocation, undefined);

    assert.match(
      (await report('--fix')).output,
      /Saved the place of 1 campaign/,
    );
    assert.deepEqual((await read(moved)).originalLocation, HERE);
    assert.match((await report()).output, /No campaign needs/);
  });
});

describe('addEventDates.js', () => {
  let creator, helper;
  before(async () => {
    [creator, helper] = await Promise.all([t.makeUser(), t.makeUser()]);
  });
  beforeEach(() => t.Campaign.collection.deleteMany({}));
  after(() => Participation.deleteMany({ participant: helper.id }));

  const read = ({ _id }) => t.Campaign.collection.findOne({ _id });
  const slugs = (rows) => rows.map(({ slug }) => slug);
  /** What the script gives the first campaign, the second one, and so on. */
  const datesOf = (place) => ({
    eventStart: atTime(new Date(), 14 + 2 * place, '09:00'),
    eventEnd: atTime(new Date(), 14 + 2 * place, '12:00'),
  });

  /** One from before there were dates, last changed long ago. */
  const makeOld = async (fields) => {
    const campaign = await t.makeCampaign(creator, {
      type: 'participation',
      ...fields,
    });
    await t.setEvent(campaign, {});
    await t.Campaign.collection.updateOne(
      { _id: campaign._id },
      {
        $set: {
          updatedAt: new Date('2026-11-02T10:00:00Z'),
          moderationHistory: [
            { action: 'approve', from: 'pending', to: 'active' },
          ],
        },
      },
    );
    return campaign;
  };

  test('gives dates to campaigns that ask for people and have none, only with --fix', async () => {
    const drive = { type: 'community-drive' };
    const chosen = [
      await makeOld({ title: 'Clean the old well' }),
      await makeOld({ title: 'Paint the school', status: 'pending' }),
      await makeOld({ title: 'A drive with volunteers', ...drive }),
    ];
    const others = [
      await makeOld({
        title: 'A drive without',
        ...drive,
        participantGoal: undefined,
      }),
      await makeOld({ title: 'Only for money', type: 'fundraising' }),
      await makeOld({ title: 'Only for goods', type: 'goods-donation' }),
      await makeOld({ title: 'It was deleted', isDeleted: true }),
      await makeOld({ title: 'It was closed', status: 'closed' }),
      await makeOld({ title: 'It was flagged', status: 'flagged' }),
      await makeOld({ title: 'It was rejected', status: 'rejected' }),
      await t.makeCampaign(creator, { type: 'participation' }),
    ];
    const joined = await t.request('POST', `/campaign/${chosen[0].slug}/join`, {
      as: helper,
    });
    assert.equal(joined.status, 201, joined.text);
    const all = [...chosen, ...others];
    const old = await Promise.all(all.map(read));
    const notified = await Notification.countDocuments();

    const report = await addEventDates();
    assert.deepEqual(
      report,
      chosen.map(({ title, slug }, i) => ({
        title,
        slug,
        joined: i === 0 ? 1 : 0,
        dates: event.describe(datesOf(i)),
      })),
    );
    assert.match(report[0].dates, /, 9:00 am to 12:00 pm$/);
    assert.deepEqual(await Promise.all(all.map(read)), old);

    // Nothing else changes: not the status, the history or the last change
    assert.deepEqual(await addEventDates({ fix: true }), report);
    const expected = old.map((campaign, i) =>
      i < chosen.length ? { ...campaign, ...datesOf(i) } : campaign,
    );
    assert.deepEqual(await Promise.all(all.map(read)), expected);
    assert.equal(await Notification.countDocuments(), notified);

    // The second time there is nothing left to do
    assert.deepEqual(await addEventDates(), []);
    assert.deepEqual(await addEventDates({ fix: true }), []);
    assert.deepEqual(await Promise.all(all.map(read)), expected);
  });

  test('--except leaves campaigns out, and has to be right', async () => {
    const [first, second, third] = [
      await makeOld({ title: 'Clean the old well' }),
      await makeOld({ title: 'Paint the school' }),
      await makeOld({ title: 'Plant a hedge' }),
    ];
    await assert.rejects(
      addEventDates({ fix: true, except: [first.slug, 'clean-the-old-wall'] }),
      /No campaign found with slug "clean-the-old-wall". Nothing was changed/,
    );
    assert.equal((await read(second)).eventStart, undefined);

    const except = [first.slug, third.slug];
    const report = await addEventDates({ fix: true, except });
    assert.deepEqual(slugs(report), [second.slug]);
    // There is no gap for those that are left out
    assert.deepEqual((await read(second)).eventStart, datesOf(0).eventStart);
    for (const campaign of [first, third]) {
      assert.equal((await read(campaign)).eventStart, undefined);
    }
    assert.deepEqual(await addEventDates({ fix: true, except }), []);
  });

  test('every date follows the rules, also with more campaigns than fit into a year', async () => {
    const campaign = await read(await makeOld());
    await t.Campaign.collection.insertMany(
      Array.from({ length: 199 }, (_, i) => ({
        ...campaign,
        _id: new mongoose.Types.ObjectId(),
        slug: `copy-${i}`,
      })),
    );
    assert.equal((await addEventDates({ fix: true })).length, 200);

    const days = new Set();
    for await (const saved of t.Campaign.collection.find()) {
      assert.equal(event.findProblem(saved), null);
      days.add(saved.eventStart.getTime());
    }
    // Nearly a year is used before it begins again
    assert.ok(days.size >= 176 && days.size <= 177, String(days.size));
  });

  test('refuses production, and explains itself with a wrong argument', async () => {
    const campaign = await makeOld();
    const DATABASE = `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${t.Campaign.db.name}?directConnection=true`;
    for (const NODE_ENV of ['production', 'Production ']) {
      for (const args of [[], ['--fix']]) {
        const { code, output } = await runWith(
          { DATABASE, NODE_ENV },
          'addEventDates.js',
          ...args,
        );
        assert.equal(code, 1);
        assert.match(output, /^Refused: NODE_ENV is production/);
      }
    }
    for (const args of [
      ['--delete'],
      ['--fix', 'more'],
      ['--except'],
      ['--except', '--fix'],
    ]) {
      const { code, output } = await runWith(
        { DATABASE },
        'addEventDates.js',
        ...args,
      );
      assert.equal(code, 1);
      assert.match(output, /^Usage: .*--fix.*--except <slug>/);
    }
    assert.equal((await read(campaign)).eventStart, undefined);
  });

  test('prints the report in a terminal', async () => {
    const campaign = await makeOld({ title: 'Clean the old well' });
    const left = [
      await makeOld({ title: 'Paint the school' }),
      await makeOld({ title: 'Plant a hedge' }),
    ];
    const { name } = t.Campaign.db;
    const DATABASE = `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${name}?directConnection=true`;
    const report = (...args) =>
      runWith(
        { DATABASE },
        'addEventDates.js',
        ...left.flatMap(({ slug }) => ['--except', slug]),
        ...args,
      );

    const { code, output } = await report();
    assert.equal(code, 0, output);
    for (const text of [
      `Database "${name}"`,
      campaign.title,
      campaign.slug,
      event.describe(datesOf(0)),
      '1 campaign(s) have no date. Nothing was changed.',
    ]) {
      assert.ok(output.includes(text), `${text} is missing in ${output}`);
    }
    for (const { slug } of left) assert.ok(!output.includes(slug), output);
    assert.equal((await read(campaign)).eventStart, undefined);

    assert.match((await report('--fix')).output, /Saved the dates of 1 camp/);
    assert.deepEqual((await read(campaign)).eventStart, datesOf(0).eventStart);
    assert.match((await report('--fix')).output, /No campaign needs a date/);
  });
});

describe('addCollectedDates.js', () => {
  let creator, donor, campaign;
  before(async () => {
    [creator, donor] = await Promise.all([t.makeUser(), t.makeUser()]);
  });
  beforeEach(async () => {
    await GoodsDonation.collection.deleteMany({});
    campaign = await t.makeCampaign(creator, {
      type: 'goods-donation',
      title: 'Rice for the river camp',
      items: [{ name: 'Rice', needed: 100, unit: 'kg' }],
    });
  });
  after(() => GoodsDonation.collection.deleteMany({}));

  const read = ({ _id }) => GoodsDonation.collection.findOne({ _id });
  const readAll = (all) => Promise.all(all.map(read));
  const ids = (rows) => rows.map(({ pledge }) => pledge);
  const patch = async ({ _id }, how, as) => {
    const res = await t.request('PATCH', `/goods-donations/${_id}/${how}`, {
      as,
    });
    assert.equal(res.status, 200, res.text);
  };

  const pledge = async () => {
    const res = await t.request(
      'POST',
      `/goods-donations/campaigns/${campaign.slug}`,
      {
        as: donor,
        body: {
          address: '12 Main Road, Nagpur',
          items: [{ item: 'Rice', quantity: 4 }],
          preferredCollectionDate: new Date(Date.now() + 7 * 864e5),
        },
      },
    );
    assert.equal(res.status, 201, res.text);
    return { _id: new mongoose.Types.ObjectId(res.data.donation._id) };
  };
  const change = ({ _id }, update) =>
    GoodsDonation.collection.updateOne({ _id }, update);

  /** Collected on the website, before it kept the day. */
  const makeOld = async (times) => {
    const made = await pledge();
    await patch(made, 'collect', creator);
    await change(made, {
      $unset: { collectedAt: 1 },
      ...(times && { $set: times }),
    });
    return made;
  };
  // Late in the evening in UTC, so it is the next day in India
  const TIMES = {
    createdAt: new Date('2026-11-20T06:30:00Z'),
    updatedAt: new Date('2026-11-23T20:00:00Z'),
  };

  test('saves when older pledges were collected, only with --fix', async () => {
    const [late, early] = [await makeOld(), await makeOld(TIMES)];
    const ends = [await pledge(), await pledge(), await pledge()];
    await patch(ends[0], 'collect', creator); // has its day already
    await patch(ends[1], 'release', creator);
    await patch(ends[2], 'cancel', donor);
    const all = [late, early, ...ends, await pledge()];
    const old = await readAll(all);
    const notified = await Notification.countDocuments();

    const report = await addCollectedDates();
    assert.deepEqual(ids(report.found), [String(early._id), String(late._id)]);
    assert.deepEqual(report.unclear, []);
    assert.deepEqual(report.found[0], {
      pledge: String(early._id),
      items: '4 kg Rice',
      campaign: 'Rice for the river camp',
      pledged: '20 Nov 2026',
      collected: '24 Nov 2026, 1:30 am',
    });
    assert.deepEqual(await readAll(all), old);

    // Nothing else changes, also not the last change
    assert.deepEqual(await addCollectedDates({ fix: true }), report);
    const expected = old.map((one, i) =>
      i < 2 ? { ...one, collectedAt: one.updatedAt } : one,
    );
    assert.deepEqual(await readAll(all), expected);
    assert.equal(await Notification.countDocuments(), notified);

    // The second time there is nothing left to do
    const nothing = { found: [], unclear: [] };
    assert.deepEqual(await addCollectedDates(), nothing);
    assert.deepEqual(await addCollectedDates({ fix: true }), nothing);
    assert.deepEqual(await readAll(all), expected);
  });

  test('it is the day that the website would have saved', async () => {
    const made = await pledge();
    await patch(made, 'collect', creator);
    const { collectedAt } = await read(made);
    await change(made, { $unset: { collectedAt: 1 } });
    await addCollectedDates({ fix: true });
    const saved = (await read(made)).collectedAt;
    assert.ok(Math.abs(saved - collectedAt) < 1000, `${saved} ${collectedAt}`);

    // And the receipt has it
    const { data } = await t.request(
      'GET',
      `/goods-donations/${made._id}/receipt`,
      { as: donor },
    );
    assert.equal(data.receipt.collectedAt, saved.toISOString());
  });

  test('leaves those alone whose time can not be right', async () => {
    const { createdAt } = TIMES;
    const unclear = [
      await makeOld({ createdAt, updatedAt: createdAt }),
      await makeOld({ createdAt, updatedAt: new Date('2026-11-19T06:30:00Z') }),
      await makeOld({ createdAt, updatedAt: new Date(Date.now() + 864e5) }),
      await makeOld(),
    ];
    await change(unclear[3], { $unset: { updatedAt: 1 } });
    const good = await makeOld(TIMES);
    await t.Campaign.collection.deleteOne({ _id: campaign._id });

    for (const fix of [false, true]) {
      const report = await addCollectedDates({ fix });
      assert.deepEqual(ids(report.found), [String(good._id)]);
      assert.equal(report.found[0].campaign, '(erased)');
      assert.deepEqual(
        ids(report.unclear).sort(),
        unclear.map(({ _id }) => String(_id)).sort(),
      );
    }
    for (const one of await readAll(unclear)) {
      assert.ok(!('collectedAt' in one));
    }
    assert.deepEqual((await read(good)).collectedAt, TIMES.updatedAt);
  });

  test('explains itself with a wrong argument, and prints the report', async () => {
    const [made, unclear] = [
      await makeOld(TIMES),
      await makeOld({ ...TIMES, updatedAt: TIMES.createdAt }),
    ];
    const { name } = t.Campaign.db;
    const DATABASE = `mongodb://127.0.0.1:${process.env.TEST_DB_PORT}/${name}?directConnection=true`;
    const start = (...args) =>
      runWith({ DATABASE }, 'addCollectedDates.js', ...args);

    for (const args of [['--delete'], ['--fix', 'more']]) {
      const { code, output } = await start(...args);
      assert.equal(code, 1);
      assert.match(output, /^Usage: .*addCollectedDates\.js \[--fix\]/);
    }
    assert.equal((await read(made)).collectedAt, undefined);

    const { code, output } = await start();
    assert.equal(code, 0, output);
    for (const text of [
      `Database "${name}"`,
      String(made._id),
      '4 kg Rice',
      '24 Nov 2026, 1:30 am',
      '1 pledge(s) have no day of collection. Nothing was changed.',
      String(unclear._id),
      'Nobody can tell when 1 pledge(s) were collected',
    ]) {
      assert.ok(output.includes(text), `${text} is missing in ${output}`);
    }
    assert.equal((await read(made)).collectedAt, undefined);

    assert.match((await start('--fix')).output, /Saved the day .* of 1 pledge/);
    assert.deepEqual((await read(made)).collectedAt, TIMES.updatedAt);
    assert.match((await start('--fix')).output, /No pledge needs a day/);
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
    assert.equal(created.length, 18);
    assert.deepEqual(await reconcile(), []);
    assert.equal(created.filter((c) => c.status === 'active').length, 17);
    assert.equal(created.filter((c) => c.status === 'closed').length, 1);
    assert.equal(new Set(created.map((c) => c.location.address)).size, 18);
    for (const { title, amountRaised, amountNeeded } of created) {
      assert.doesNotMatch(title, /\d/);
      assert.ok(!(amountRaised > amountNeeded));
    }
    // Dates are worked out from today, so that people can always join
    const events = created.filter(({ participantGoal }) => participantGoal);
    assert.equal(events.length, 4);
    for (const { title, eventStart, eventEnd } of events) {
      assert.ok(eventStart > new Date(), title);
      assert.ok(eventEnd > eventStart, title);
    }
    assert.equal(created.filter((c) => c.eventStart).length, 4);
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
      assert.match(output, /18 campaign\(s\)[^]*Nothing was changed/);
      assert.equal(await t.Campaign.countDocuments(), 19);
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
