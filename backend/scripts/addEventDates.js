/**
 * ONLY FOR TEST DATA, because the dates are made up. Nobody has planned these
 * events, so never use this where real people join campaigns.
 *
 * Give a date to campaigns that ask for people and are older than event dates.
 *
 *   node scripts/addEventDates.js          only report (changes nothing)
 *   node scripts/addEventDates.js --fix    also save the dates
 *
 *   --except <slug>   leave out this campaign. Can be used more than once
 *
 * It takes active and pending campaigns that have no date, the oldest first.
 * The first event is in 14 days, from 9:00 am to 12:00 pm in India, and each
 * next one 2 days later. An event can start at most 1 year ahead, so after
 * about 175 campaigns it begins again with the first day.
 *
 * Nothing else changes, also not the history or the time of the last change,
 * and nobody is notified. It refuses to run in production.
 */
const path = require('path');
const { parseArgs } = require('util');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const event = require('../utils/eventTime');
const { atTime } = require('../utils/indiaTime');
const { whereAsksFor } = require('../utils/needs');

const FIRST_IN_DAYS = 14;
const DAYS_APART = 2;
const [FROM, TO] = ['09:00', '12:00'];

const WITHOUT_DATE = {
  ...whereAsksFor('people'),
  eventStart: null,
  status: { $in: ['active', 'pending'] },
  isDeleted: { $ne: true },
};

const makeEvent = (place, now) => {
  const days = FIRST_IN_DAYS + place * DAYS_APART;
  return {
    eventStart: atTime(now, days, FROM),
    eventEnd: atTime(now, days, TO),
  };
};

/** With a typing mistake, the campaign to leave out would get a date too. */
const requireCampaigns = async (slugs) => {
  for (const slug of slugs) {
    if (!(await Campaign.exists({ slug }))) {
      throw new Error(
        `No campaign found with slug "${slug}". Nothing was changed.`,
      );
    }
  }
};

/** Save it, unless somebody gave it a date or closed the campaign meanwhile. */
const save = async ({ _id }, dates) => {
  const { modifiedCount } = await Campaign.collection.updateOne(
    { _id, ...WITHOUT_DATE },
    { $set: dates },
  );
  return modifiedCount === 1;
};

/** Returns a { title, slug, joined, dates } for each campaign. */
const addEventDates = async ({ fix = false, except = [] } = {}) => {
  await requireCampaigns(except);
  // Read and written directly, so the time of the last change stays the same
  const campaigns = await Campaign.collection
    .find({ ...WITHOUT_DATE, slug: { $nin: except } })
    .sort({ createdAt: 1, _id: 1 })
    .toArray();

  const report = [];
  const now = new Date();
  let place = 0;
  for (const campaign of campaigns) {
    // The rules of the model don't check what is written directly
    if (event.findProblem(makeEvent(place, now), now)) place = 0;
    const dates = makeEvent(place, now);
    place += 1;
    if (fix && !(await save(campaign, dates))) continue;
    report.push({
      title: campaign.title,
      slug: campaign.slug || String(campaign._id),
      joined: campaign.participantCount ?? 0,
      dates: event.describe(dates),
    });
  }
  return report;
};

const readOptions = () => {
  try {
    return parseArgs({
      options: {
        fix: { type: 'boolean' },
        except: { type: 'string', multiple: true },
      },
    }).values;
  } catch {
    throw new Error(
      'Usage: node scripts/addEventDates.js [--fix] [--except <slug>]...',
    );
  }
};

const shorten = (text) =>
  text?.length > 40 ? `${text.slice(0, 37)}...` : text;

const main = async () => {
  const { fix, except } = readOptions();

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  if (process.env.NODE_ENV?.trim().toLowerCase() === 'production') {
    throw new Error(
      'Refused: NODE_ENV is production, and these dates are made up. Nothing was changed.',
    );
  }
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );
  console.log(`Database "${mongoose.connection.name}"`);

  const report = await addEventDates({ fix, except });
  if (report.length === 0) {
    console.log('No campaign needs a date.');
    return;
  }
  console.table(report.map((row) => ({ ...row, title: shorten(row.title) })));
  console.log(
    fix
      ? `Saved the dates of ${report.length} campaign(s).`
      : `${report.length} campaign(s) have no date. Nothing was changed. ` +
          'Run again with --fix to save the dates above.',
  );
};

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = addEventDates;
