/**
 * Fill the database on your own computer with ten made-up campaigns, so that
 * the website looks like it is in use. What they are is in demoData.js, and
 * how to set up such a database in demo-photos/README.md.
 *
 *   node scripts/demoCampaigns.js            create them, in place of old ones
 *   node scripts/demoCampaigns.js --remove   only delete them again
 *
 * It refuses to run in production, and with a database that isn't on this
 * computer. Before it deletes anything, it shows what and waits for a "yes".
 * User accounts are never deleted, also not the ones it has made.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const readline = require('readline/promises');
const mongoose = require('mongoose');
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
const { findExtension } = require('../utils/images');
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

/**
 * After connecting: "localhost" can also be a tunnel to another computer. The
 * database itself says where it runs.
 */
const requireLocalServer = async () => {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName) {
    refuse(
      'this MongoDB is not a replica set, which donations and pledges need. See scripts/demo-photos/README.md.',
    );
  }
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
    .filter((address) => address?.startsWith('/uploads/'));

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

const findOrCreatePerson = async (name, role = 'user') => {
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
      name,
      email,
      role,
      password: PASSWORD,
      passwordConfirm: PASSWORD,
    })
  );
};

/** What the website does when a payment arrives, only without Razorpay. */
const donate = async (campaign, donor, amount) => {
  const id = crypto.randomUUID();
  await Donation.create({
    donor: donor._id,
    campaign: campaign._id,
    amount,
    razorpayOrderId: `order_demo_${id}`,
    status: 'created',
  });
  await payments.capture(`order_demo_${id}`, `pay_demo_${id}`);
};

const pledge = (campaign, donor, items, day) =>
  goodsPledges.create(campaign.slug, donor, {
    items: Object.entries(items).map(([item, quantity]) => ({
      item,
      quantity,
    })),
    address: `Garden Lane, ${campaign.location.address}`,
    preferredCollectionDate: new Date(Date.now() + day * DAY).toISOString(),
  });

/** The same function that answers "Join" on the website. */
const join = (campaign, user) => {
  const res = { status: () => res, json: () => res };
  return joinCampaign({ params: { slug: campaign.slug }, user }, res);
};

/** Always in the future, on whatever day this is run. */
const readEvent = ({ inWeeks, day, from, to, weeks = 0 }) => {
  const monday = startOfWeek(new Date());
  const days = inWeeks * 7 + day;
  return {
    eventStart: atTime(monday, days, from),
    eventEnd: atTime(monday, days + weeks * 7, to),
  };
};

const createCampaign = async (demo, creator, moderator, givers, photo) => {
  const campaign = new Campaign({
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
    coverImage:
      photo && (await openStorage().save(photo.buffer, photo.extension)),
  });
  // On the website a photo is required. Everything else is checked as usual
  await campaign.validate({ pathsToSkip: photo ? [] : ['coverImage'] });
  await campaign.save({ validateBeforeSave: false });
  await moderate('approve', campaign._id, moderator._id);

  const { donations = [], collected = [], promised = [], joined = 0 } = demo;
  for (const [i, amount] of donations.entries()) {
    await donate(campaign, givers[i], amount);
  }
  for (const [i, items] of [...promised, ...collected].entries()) {
    const { _id } = await pledge(campaign, givers.at(-1 - i), items, 3 + i);
    if (i >= promised.length) await goodsPledges.collect(_id, creator._id);
  }
  for (const giver of givers.slice(0, joined)) await join(campaign, giver);
  return Campaign.findById(campaign._id);
};

/** Create all of them. Returns the campaigns. */
const createCampaigns = async (photos = {}) => {
  const moderator = await findOrCreatePerson(MODERATOR, 'moderator');
  const people = [];
  for (const name of PEOPLE) people.push(await findOrCreatePerson(name));

  const campaigns = [];
  for (const [i, demo] of CAMPAIGNS.entries()) {
    const creator = people.find(({ name }) => name === demo.organiser);
    // Starts with somebody else each time, so that not always the same give
    const givers = [...people.slice(i), ...people.slice(0, i)].filter(
      (person) => person !== creator,
    );
    campaigns.push(
      await createCampaign(
        demo,
        creator,
        moderator,
        givers,
        photos[demo.photo],
      ),
    );
  }
  return campaigns;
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
      'Photos of the other campaigns stay in the uploads folder, because\n' +
        'another database may use them, too.',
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

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--remove')) {
    throw new Error('Usage: node scripts/demoCampaigns.js [--remove]');
  }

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
  for (const campaign of await createCampaigns(photos)) {
    console.log(
      `  ✔ ${campaign.title}: ${describeProgress(campaign)}, ${campaign.status}`,
    );
  }
  const missing = CAMPAIGNS.filter(({ photo }) => !photos[photo]);
  if (missing.length > 0) {
    console.log(
      `\n${missing.length} have no photo yet. Put these into scripts/demo-photos and run this again:`,
    );
    missing.forEach(({ photo }) => console.log(`  ${photo}.jpg`));
  }
};

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = {
  createCampaigns,
  deleteCampaigns,
  findCampaigns,
  readPhotos,
  requireSafe,
};
