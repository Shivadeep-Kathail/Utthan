/**
 * Fill the database with made-up campaigns, so that the website looks like it
 * is in use. What they are is in demoData.js, and how to use this in
 * demo-photos/README.md.
 *
 *   node scripts/demoCampaigns.js            create them, in place of old ones
 *   node scripts/demoCampaigns.js --remove   only delete them again
 *   node scripts/demoCampaigns.js --live     create them on the live site, once
 *
 * The first two refuse to run in production, and with a database that isn't on
 * this computer. Before they delete anything, they show what and wait for a
 * "yes". User accounts are never deleted, also not the ones made here.
 *
 * --live refuses to run anywhere else. It never deletes anything, and changes
 * nothing while a setting, a photo or DEMO_PASSWORD is missing. When it stops
 * halfway, the next run goes on from there: everything it creates can be
 * recognised, so nothing is created twice.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const readline = require('readline/promises');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { findProblems, getDatabase } = require('../config/settings');
const { joinCampaign } = require('../controllers/participationController');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const User = require('../models/userModel');
const { moderate } = require('../services/campaignLifecycle');
const goodsPledges = require('../services/goodsPledges');
const payments = require('../services/payments');
const formatRupees = require('../utils/formatRupees');
const { findExtension, isOurImage } = require('../utils/images');
const { atTime, startOfWeek } = require('../utils/indiaTime');
const { asksFor } = require('../utils/needs');
const {
  CAMPAIGNS,
  EMAIL_END,
  MODERATOR,
  PASSWORD,
  PEOPLE,
} = require('./demoData');

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];
const DAY = 24 * 60 * 60 * 1000;
const PHOTOS = path.join(__dirname, 'demo-photos');
const PHOTO_ENDINGS = ['jpg', 'jpeg', 'png', 'webp'];
const MAX_PHOTO = 5 * 1024 * 1024; // the same as for an upload
const MIN_PASSWORD = 16; // on the live site, where one account is a moderator
const PAYOUT = { method: 'upi', upiId: 'demo@examplebank' };

/* ---- Safety ---- */

const refuse = (reason) => {
  throw new Error(`Refused: ${reason} Nothing was changed.`);
};

const requireLocalHosts = (hosts) => {
  const remote = hosts.filter((host) => !LOCAL_HOSTS.includes(host));
  if (hosts.length > 0 && remote.length === 0) return;
  refuse(
    `the database is on ${remote.join(', ') || 'an unknown computer'}, not on localhost.`,
  );
};

/** Before connecting: may this script work with this database at all? */
const requireSafe = (address, environment) => {
  if (environment?.trim().toLowerCase() === 'production') {
    refuse('NODE_ENV is production.');
  }
  if (!address) refuse('DATABASE is not set.');
  // Read by the program that connects, so both see the same computers
  const { srvHost, hosts } = new mongoose.mongo.MongoClient(address).options;
  requireLocalHosts(
    srvHost
      ? [srvHost]
      : hosts.map(({ host, socketPath }) => host ?? socketPath),
  );
};

/** What the database says about itself. */
const readServer = async () => {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName) {
    refuse(
      'this MongoDB is not a replica set, which donations and pledges need. See scripts/demo-photos/README.md.',
    );
  }
  return hello;
};

/**
 * After connecting: "localhost" can also be a tunnel to another computer. The
 * database itself says where it runs.
 */
const requireLocalServer = async () => {
  const hello = await readServer();
  requireLocalHosts(
    [...hello.hosts, ...(hello.passives ?? [])].map((host) =>
      host.replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1'),
    ),
  );
};

/* ---- Deleting ---- */

const byAge = (filter) =>
  Campaign.find(filter).populate('creator', 'name').sort('createdAt');

/** Every campaign, as { demo, others }. The demo accounts made the first. */
const findCampaigns = async () => {
  const creators = (await User.find().select('email'))
    .filter(({ email }) => email.endsWith(EMAIL_END))
    .map(({ _id }) => _id);
  return {
    demo: await byAge({ creator: { $in: creators } }),
    others: await byAge({ creator: { $nin: creators } }),
  };
};

/** A filter for the notifications about these campaigns. */
const aboutThem = async (campaigns, ids) => {
  const pages = campaigns.flatMap(({ slug }) => [
    `/campaigns/${slug}`,
    `/campaigns/${slug}/edit`,
  ]);
  const pageOf = new Map(
    campaigns.map(({ _id, slug }) => [String(_id), `/campaigns/${slug}`]),
  );
  const pledges = await GoodsDonation.find({ campaign: { $in: ids } });
  const pledgePages = pledges.map(
    ({ _id, campaign }) => `${pageOf.get(String(campaign))}?pledge=${_id}`,
  );
  // Some lead to the list of donations and only name the campaign. Not when
  // one with the same title stays
  const kept = await Campaign.distinct('title', { _id: { $nin: ids } });
  const titles = campaigns
    .map(({ title }) => title)
    .filter((title) => !kept.includes(title));
  return {
    $or: [
      { link: { $in: [...pages, ...pledgePages] } },
      ...titles.map((title) => ({
        $expr: { $gte: [{ $indexOfCP: ['$text', `"${title}"`] }, 0] },
      })),
    ],
  };
};

/** Everything that belongs to these campaigns, as [model, filter]. */
const findRecords = async (campaigns) => {
  const ids = campaigns.map(({ _id }) => _id);
  const ofThem = { campaign: { $in: ids } };
  return {
    donations: [Donation, ofThem],
    pledges: [GoodsDonation, ofThem],
    participants: [Participation, ofThem],
    notifications: [Notification, await aboutThem(campaigns, ids)],
    campaigns: [Campaign, { _id: { $in: ids } }],
  };
};

/** How many of each would be deleted: { donations: 12, pledges: 3, … } */
const countRecords = async (campaigns) => {
  const counts = {};
  for (const [name, [Model, filter]] of Object.entries(
    await findRecords(campaigns),
  )) {
    counts[name] = await Model.countDocuments(filter);
  }
  return counts;
};

/** Delete campaigns for good, with everything except the people. */
const deleteCampaigns = async (campaigns) => {
  const records = await findRecords(campaigns);
  await mongoose.connection.transaction(async (session) => {
    for (const [Model, filter] of Object.values(records)) {
      await Model.deleteMany(filter, { session });
    }
  });
};

const photosOf = (campaigns) =>
  campaigns
    .flatMap(({ coverImage, images }) => [coverImage, ...images])
    .filter(isOurImage);

// Not at the top: it reads UPLOAD_DIR, which config.env may set, when loaded
const openStorage = () => require('../services/imageStorage');

/* ---- Creating ---- */

/** Read the photos from the folder, as { name: { buffer, extension } }. */
const readPhotos = async (folder = PHOTOS) => {
  const files = await fs.readdir(folder).catch(() => []);
  const photos = {};
  for (const { photo } of CAMPAIGNS) {
    const file = files.find((name) =>
      PHOTO_ENDINGS.some((end) => name.toLowerCase() === `${photo}.${end}`),
    );
    if (!file) continue;
    const buffer = await fs.readFile(path.join(folder, file));
    const extension = findExtension(buffer);
    if (!extension) refuse(`${file} is not a photo.`);
    if (buffer.length > MAX_PHOTO) refuse(`${file} is larger than 5 MB.`);
    photos[photo] = { buffer, extension };
  }
  return photos;
};

const toEmail = (name) =>
  `${name.toLowerCase().replaceAll(' ', '.')}${EMAIL_END}`;

/**
 * An id that is the same in every run. So the next run finds what is already
 * there, and the database itself refuses to have it twice.
 */
const toId = (name) =>
  new mongoose.Types.ObjectId(
    crypto
      .createHash('sha256')
      .update(`utthan demo ${name}`)
      .digest('hex')
      .slice(0, 24),
  );

const findOrCreatePerson = async (name, password, role = 'user') => {
  const email = toEmail(name);
  const person = await User.findOne({ email });
  if (person?.isDeleted) {
    throw new Error(
      `The account ${email} is deactivated. Recover it as an admin first.`,
    );
  }
  return (
    person ??
    User.create({
      _id: toId(email),
      name,
      email,
      role,
      password,
      passwordConfirm: password,
    })
  );
};

/** What the website does when a payment arrives, only without Razorpay. */
const donate = async (campaign, donor, amount, number) => {
  const id = `demo_${campaign._id}_${number}`;
  const order = { razorpayOrderId: `order_${id}` };
  const donation =
    (await Donation.findOne(order)) ??
    (await Donation.create({
      ...order,
      donor: donor._id,
      campaign: campaign._id,
      amount,
      status: 'created',
    }));
  if (donation.status === 'created') {
    await payments.capture(order.razorpayOrderId, `pay_${id}`);
  }
};

/** Nobody pledges twice to the same campaign here. */
const pledge = async (campaign, donor, items, day) =>
  (await GoodsDonation.findOne({
    campaign: campaign._id,
    donor: donor._id,
  })) ??
  goodsPledges.create(campaign.slug, donor, {
    items: Object.entries(items).map(([item, quantity]) => ({
      item,
      quantity,
    })),
    address: `Garden Lane, ${campaign.location.address}`,
    preferredCollectionDate: new Date(Date.now() + day * DAY).toISOString(),
  });

/** The same function that answers "Join" on the website. */
const join = async (campaign, user) => {
  const participation = { campaign: campaign._id, participant: user._id };
  if (await Participation.exists(participation)) return;
  const res = { status: () => res, json: () => res };
  await joinCampaign({ params: { slug: campaign.slug }, user }, res);
};

/** Always in the future, on whatever day this is run. */
const readEvent = ({ inWeeks, day, from, to, weeks = 0 }, now = new Date()) => {
  const monday = startOfWeek(now);
  const days = inWeeks * 7 + day;
  return {
    eventStart: atTime(monday, days, from),
    eventEnd: atTime(monday, days + weeks * 7, to),
  };
};

const findOrCreateCampaign = async (demo, creator, photo) => {
  const _id = toId(demo.photo);
  const existing = await Campaign.findById(_id);
  if (existing) return existing;

  const campaign = new Campaign({
    _id,
    title: demo.title,
    description: demo.description,
    type: demo.type,
    category: demo.category,
    tags: demo.tags,
    amountNeeded: demo.amountNeeded,
    participantGoal: demo.participantGoal,
    ...(demo.event && readEvent(demo.event)),
    items: demo.items,
    location: { coordinates: demo.coordinates, address: demo.city },
    payoutDetails: asksFor(demo, 'money') ? PAYOUT : undefined,
    creator: creator._id,
    createdAt: new Date(Date.now() - demo.daysAgo * DAY),
  });
  // On the website a photo is required. Everything else is checked as usual,
  // and before the photo is stored
  await campaign.validate({ pathsToSkip: ['coverImage'] });
  if (photo) {
    const { buffer, extension } = photo;
    campaign.coverImage = await openStorage().save(buffer, extension);
  }
  return campaign.save({ validateBeforeSave: false });
};

/** Create a campaign with its gifts, or only what is missing of them. */
const createCampaign = async (demo, creator, moderator, givers, photo) => {
  const campaign = await findOrCreateCampaign(demo, creator, photo);
  const { _id } = campaign;
  const isStill = (status) =>
    Campaign.exists({ _id, status, isDeleted: false });

  if (await isStill('pending')) await moderate('approve', _id, moderator._id);
  // After a run that stopped, somebody may have closed or hidden it. It can't
  // get any more gifts then, and stays as it is
  if (await isStill('active')) {
    const { donations = [], collected = [], promised = [], joined = 0 } = demo;
    for (const [i, amount] of donations.entries()) {
      await donate(campaign, givers[i], amount, i);
    }
    for (const [i, items] of [...promised, ...collected].entries()) {
      const { _id: id, status } = await pledge(
        campaign,
        givers.at(-1 - i),
        items,
        3 + i,
      );
      if (i >= promised.length && status === 'pledged') {
        await goodsPledges.collect(id, creator._id);
      }
    }
    for (const giver of givers.slice(0, joined)) await join(campaign, giver);
  }
  return Campaign.findById(_id);
};

/**
 * Create all of them, or what is missing. `password` is for every new account,
 * and `onCreated` gets each campaign when it is complete. Returns all campaigns.
 */
const createCampaigns = async (
  photos = {},
  { password = PASSWORD, onCreated = () => {} } = {},
) => {
  const moderator = await findOrCreatePerson(MODERATOR, password, 'moderator');
  const people = [];
  for (const name of PEOPLE) {
    people.push(await findOrCreatePerson(name, password));
  }

  const campaigns = [];
  for (const [i, demo] of CAMPAIGNS.entries()) {
    const creator = people.find(({ name }) => name === demo.organiser);
    // Starts with somebody else each time, so that not always the same give
    const givers = [...people.slice(i), ...people.slice(0, i)].filter(
      (person) => person !== creator,
    );
    const campaign = await createCampaign(
      demo,
      creator,
      moderator,
      givers,
      photos[demo.photo],
    );
    campaigns.push(campaign);
    onCreated(campaign);
  }
  return campaigns;
};

/* ---- On the live site ---- */

const refuseAll = (problems) => {
  throw new Error(
    `Refused, and nothing was changed:\n  ${problems.join('\n  ')}`,
  );
};

const findPasswordProblems = (password) => {
  if (!password?.trim()) return ['Missing setting: DEMO_PASSWORD'];
  if (password === PASSWORD) {
    return ['DEMO_PASSWORD is the public one, which everybody can read'];
  }
  if (password.length < MIN_PASSWORD) {
    return [
      `DEMO_PASSWORD is too short. It needs at least ${MIN_PASSWORD} characters`,
    ];
  }
  return bcrypt.truncates(password)
    ? ['DEMO_PASSWORD is too long. It can have at most 72 letters']
    : [];
};

/**
 * Are the demo accounts that are already there ours? Their addresses are
 * public, and nobody has to confirm theirs, so a stranger could have one.
 */
const requireOwnPeople = async (password) => {
  const people = await User.find({
    email: { $in: [MODERATOR, ...PEOPLE].map(toEmail) },
  }).select('+password');
  const stranger = people.find(({ _id, email }) => !_id.equals(toId(email)));
  if (stranger) {
    refuse(
      `somebody else has signed up as ${stranger.email}. Delete that account first.`,
    );
  }
  const [one] = people;
  if (one && !(await one.correctPassword(password, one.password))) {
    refuse(
      'DEMO_PASSWORD is not the one of the first run, and some accounts already have that.',
    );
  }
};

// Says that everything was created. The campaigns can't tell: an admin may have
// deleted some of them since
const getRuns = () => mongoose.connection.collection('demoruns');

const WHAT_NEXT =
  'Now set the normal start command again. After that, delete DEMO_PASSWORD.';

/** Once, from these settings and the photos in this folder. */
const runLive = async (env = process.env, folder = PHOTOS) => {
  if (env.NODE_ENV !== 'production') {
    refuse('--live is only for the live site, where NODE_ENV is production.');
  }
  const photos = await readPhotos(folder);
  const problems = [
    ...findPasswordProblems(env.DEMO_PASSWORD),
    ...CAMPAIGNS.filter(({ photo }) => !photos[photo]).map(
      ({ photo }) => `Missing photo: scripts/demo-photos/${photo}.jpg`,
    ),
  ];
  const settings = findProblems(env);
  if (settings.length > 0) refuseAll([...settings, ...problems]);

  await mongoose.connect(getDatabase(env), { serverSelectionTimeoutMS: 10000 });
  // Before the problems: the server starts with the same command after every
  // sleep, and DEMO_PASSWORD may be gone by then
  const finished = await getRuns().findOne({ _id: 'campaigns' });
  if (finished) {
    console.log(
      `The demo campaigns were already created on ${finished.at.toDateString()}. Nothing was changed.\n${WHAT_NEXT}`,
    );
    return;
  }
  if (problems.length > 0) refuseAll(problems);
  await readServer();
  await requireOwnPeople(env.DEMO_PASSWORD);

  console.log('Creating the demo campaigns. This takes a few minutes.');
  let complete = 0;
  try {
    await createCampaigns(photos, {
      password: env.DEMO_PASSWORD,
      onCreated: (campaign) => {
        complete += 1;
        console.log(describeCreated(campaign));
      },
    });
    await getRuns().insertOne({ _id: 'campaigns', at: new Date() });
  } catch (err) {
    throw new Error(
      `${err.message}\n` +
        `Stopped halfway: ${complete} of ${CAMPAIGNS.length} campaigns are complete.\n` +
        'What is there can stay. Deploy again with the same start command and the same DEMO_PASSWORD. It goes on from here, and creates nothing twice.',
      { cause: err },
    );
  }
  console.log(`All ${complete} demo campaigns are there. ${WHAT_NEXT}`);
};

/* ---- In the terminal ---- */

/** Ctrl+C stops everything, and so does it when nobody is there to answer. */
const ask = async (question) => {
  const terminal = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const closed = new Promise((_, reject) => {
    terminal.once('close', () => {
      reject(new Error('\nStopped. Nothing was changed.'));
    });
  });
  try {
    const answer = await Promise.race([
      terminal.question(question).catch(() => closed),
      closed,
    ]);
    return answer.trim().toLowerCase();
  } finally {
    terminal.close();
  }
};

const describe = ({ title, creator, status, isDeleted, createdAt }) =>
  `${title} (by ${creator?.name ?? 'an erased account'}, ` +
  `${isDeleted ? 'deleted' : status}, ${createdAt?.toDateString() ?? 'no date'})`;

/** Which of the campaigns that aren't ours are old test campaigns? */
const chooseOldOnes = async (others) => {
  if (others.length === 0) return [];
  console.log(`\nOther campaigns in this database (${others.length}):`);
  others.forEach((campaign, i) => {
    console.log(`  ${i + 1}  ${describe(campaign)}`);
  });
  const answer = await ask(
    '\nWhich of these are old test campaigns to delete?\n' +
      'Write their numbers, such as 1 3, or "all". Press Enter to keep them: ',
  );
  if (answer === 'all') return others;
  return [...new Set(answer.split(/[\s,]+/).filter(Boolean))].map(
    (number) =>
      (/^\d+$/.test(number) && others[number - 1]) ||
      refuse(`"${number}" is not one of the numbers.`),
  );
};

/** Show what would be deleted, and delete it after a "yes". */
const deleteAfterYes = async (demo, old) => {
  const campaigns = [...demo, ...old];
  const { campaigns: total, ...counts } = await countRecords(campaigns);
  const photos = photosOf(demo);
  const [paid] = await Donation.aggregate([
    {
      $match: {
        campaign: { $in: campaigns.map(({ _id }) => _id) },
        status: 'captured',
      },
    },
    { $group: { _id: null, sum: { $sum: '$amount' } } },
  ]);

  console.log(`\nThis would be deleted for good, ${total} campaign(s):`);
  campaigns.forEach((campaign) => console.log(`  - ${describe(campaign)}`));
  console.log('With everything that belongs to them:');
  Object.entries(counts).forEach(([name, count]) => {
    const sum = name === 'donations' && paid;
    console.log(
      `  - ${count} ${name}${sum ? `, ${formatRupees(paid.sum)} in all` : ''}`,
    );
  });
  console.log(`  - ${photos.length} photo(s) of the demo campaigns`);
  if (old.length > 0) {
    console.log(
      'Photos of the other campaigns are kept, because another database may\n' +
        'use them, too.',
    );
  }
  console.log('User accounts are kept.');

  if ((await ask('\nType yes to delete this: ')) !== 'yes') return false;
  await deleteCampaigns(campaigns);
  await Promise.all(photos.map(openStorage().remove));
  console.log(`Deleted ${total} campaign(s).`);
  return true;
};

const describeProgress = (campaign) => {
  const { amountRaised, amountNeeded, participantCount } = campaign;
  return [
    asksFor(campaign, 'money') &&
      `${formatRupees(amountRaised)} of ${formatRupees(amountNeeded)}`,
    asksFor(campaign, 'goods') &&
      `${Math.round(campaign.goodsProgress)}% of the goods`,
    asksFor(campaign, 'people') &&
      `${participantCount} of ${campaign.participantGoal} people`,
  ]
    .filter(Boolean)
    .join(', ');
};

const describeCreated = (campaign) =>
  `  ✔ ${campaign.title}: ${describeProgress(campaign)}, ${campaign.status}`;

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || ![undefined, '--remove', '--live'].includes(option)) {
    throw new Error('Usage: node scripts/demoCampaigns.js [--remove | --live]');
  }
  if (option === '--live') return runLive();

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  const address = process.env.DATABASE?.replace(
    '<PASSWORD>',
    process.env.DATABASE_PWD,
  );
  requireSafe(address, process.env.NODE_ENV);
  await mongoose.connect(address, { serverSelectionTimeoutMS: 5000 });
  await requireLocalServer();
  const { host, port, name } = mongoose.connection;
  console.log(`Database "${name}" on ${host}:${port}`);

  const isRemoving = option === '--remove';
  const photos = isRemoving ? {} : await readPhotos();
  const { demo, others } = await findCampaigns();
  const old = isRemoving ? [] : await chooseOldOnes(others);
  if (demo.length + old.length > 0) {
    if (!(await deleteAfterYes(demo, old))) {
      console.log('Nothing was changed.');
      return;
    }
  } else if (isRemoving) {
    console.log('There are no demo campaigns.');
  }
  if (isRemoving) return;

  console.log(
    '\nCreating the campaigns. The first time takes a little longer.',
  );
  await createCampaigns(photos, {
    onCreated: (campaign) => console.log(describeCreated(campaign)),
  });
  const missing = CAMPAIGNS.filter(({ photo }) => !photos[photo]);
  if (missing.length > 0) {
    console.log(
      `\n${missing.length} have no photo yet. Put these into scripts/demo-photos and run this again:`,
    );
    missing.forEach(({ photo }) => console.log(`  ${photo}.jpg`));
  }
};

/** Say what went wrong, and end with an error then. */
const finish = (work) =>
  work
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());

if (require.main === module) finish(main());

module.exports = {
  createCampaigns,
  deleteCampaigns,
  findCampaigns,
  finish,
  readEvent,
  readPhotos,
  requireSafe,
  runLive,
};
