/**
 * Save the day of collection for goods that were collected before the website
 * kept it, so that their receipts can show it. This is only needed once.
 *
 *   node scripts/addCollectedDates.js          only report (changes nothing)
 *   node scripts/addCollectedDates.js --fix    also save the days
 *
 * It takes the time when the pledge was last changed. That is when the organiser
 * marked it as collected, because the website never changes a pledge after that.
 * Somebody who changed the database by hand may have changed this time too, so
 * look at the days before you use --fix.
 *
 * A pledge without a time that can be right is listed separately and left alone,
 * also with --fix. Its receipt goes on without the day.
 *
 * Nothing else changes, also not the time of the last change, and nobody is
 * notified.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const { describeItem } = require('../utils/units');

const WITHOUT_DAY = { status: 'collected', collectedAt: null };

const write = (options) => {
  const { format } = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  });
  return (moment) => (moment ? format(moment) : 'unknown');
};
const writeDay = write();
const writeMoment = write({
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** Collected after it was pledged, and not in the future. */
const canBeRight = ({ createdAt, updatedAt }) =>
  updatedAt > createdAt && updatedAt <= new Date();

/** Save it, unless the pledge was changed meanwhile. */
const save = async ({ _id, updatedAt }) => {
  const { modifiedCount } = await GoodsDonation.collection.updateOne(
    { _id, updatedAt, ...WITHOUT_DAY },
    { $set: { collectedAt: updatedAt } },
  );
  return modifiedCount === 1;
};

/** Returns { found, unclear }, both with a row for each pledge. */
const addCollectedDates = async ({ fix = false } = {}) => {
  // Read and written directly, so the time of the last change stays the same
  const pledges = await GoodsDonation.collection
    .find(WITHOUT_DAY)
    .sort({ updatedAt: 1, _id: 1 })
    .toArray();
  const campaigns = await Campaign.collection
    .find({ _id: { $in: pledges.map(({ campaign }) => campaign) } })
    .project({ title: 1 })
    .toArray();
  const titles = new Map(campaigns.map(({ _id, title }) => [`${_id}`, title]));

  const found = [];
  const unclear = [];
  for (const pledge of pledges) {
    const isRight = canBeRight(pledge);
    if (fix && isRight && !(await save(pledge))) continue;
    (isRight ? found : unclear).push({
      pledge: String(pledge._id),
      items: pledge.items
        .map(({ item, quantity, unit }) => describeItem(item, quantity, unit))
        .join(', '),
      campaign: titles.get(`${pledge.campaign}`) ?? '(erased)',
      pledged: writeDay(pledge.createdAt),
      collected: writeMoment(pledge.updatedAt),
    });
  }
  return { found, unclear };
};

const shorten = (text) =>
  text.length > 40 ? `${text.slice(0, 37)}...` : text;

const print = (rows) =>
  console.table(
    rows.map((row) => ({
      ...row,
      items: shorten(row.items),
      campaign: shorten(row.campaign),
    })),
  );

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--fix')) {
    throw new Error('Usage: node scripts/addCollectedDates.js [--fix]');
  }
  const fix = option === '--fix';

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );
  console.log(`Database "${mongoose.connection.name}"`);

  const { found, unclear } = await addCollectedDates({ fix });
  if (found.length > 0) {
    print(found);
    console.log(
      fix
        ? `Saved the day of collection of ${found.length} pledge(s).`
        : `${found.length} pledge(s) have no day of collection. Nothing was changed. ` +
            'Look at the days above (Indian time), and run again with --fix to save them.',
    );
  } else {
    console.log('No pledge needs a day of collection.');
  }
  if (unclear.length > 0) {
    print(unclear);
    console.log(
      `Nobody can tell when ${unclear.length} pledge(s) were collected, so they are left alone.`,
    );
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

module.exports = addCollectedDates;
