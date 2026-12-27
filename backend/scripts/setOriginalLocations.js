/**
 * Set the original place of campaigns that were approved before the website
 * kept it. Their creators can move them anywhere until then, see
 * services/campaignPlace.js. This is only needed once.
 *
 *   node scripts/setOriginalLocations.js          only report (changes nothing)
 *   node scripts/setOriginalLocations.js --fix    also save the places
 *
 * It takes the place where each campaign is now. That includes campaigns that
 * wait for another review, and deleted ones, because an admin can restore them.
 *
 * The report has up to three lists:
 *
 *   1. Campaigns that never moved, as far as their history shows.
 *   2. Campaigns whose history says that the place was changed. It may not be
 *      the original one any more, so look at these before you use --fix. If one
 *      is wrong, use --fix first, and then move the campaign on the website as
 *      an admin. That becomes its original place.
 *   3. Campaigns that may have been approved before there was a history. Nobody
 *      can tell, so these are left alone, also with --fix. They get their place
 *      when they are approved the next time.
 *
 * The history doesn't have everything: it began on 24 December 2026, and never
 * says that a campaign was moved while it was waiting for a review. "moves not
 * recorded" shows for each campaign what may be missing.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');

// The first whole day on which every approval and every change was recorded
const HISTORY_SINCE = new Date('2026-12-25T00:00:00+05:30');

/** A campaign only gets here after it was approved. */
const AFTER_APPROVAL = ['active', 'flagged', 'closed'];

const isAfterApproval = ({ from, to }) =>
  [from, to].some((state) => AFTER_APPROVAL.includes(state));

const wasApproved = ({ status, moderationHistory = [] }) =>
  AFTER_APPROVAL.includes(status) || moderationHistory.some(isAfterApproval);

const isOld = ({ createdAt }) => !(createdAt >= HISTORY_SINCE);

/** When it could have been moved without an entry in its history. */
const findGaps = (record) => {
  const { moderationHistory = [] } = record;
  const approval = moderationHistory.findIndex(isAfterApproval);
  const hasWaitedAgain =
    approval >= 0 &&
    moderationHistory.slice(approval).some(({ to }) => to === 'pending');
  return [
    isOld(record) && 'before 25 Dec 2026',
    hasWaitedAgain && 'while waiting again',
  ].filter(Boolean);
};

/** When it was moved. The first entries don't say what was changed. */
const findMoves = ({ moderationHistory = [] }) =>
  moderationHistory
    .filter(({ action }) => ['edit', 'resubmit'].includes(action))
    .filter(({ changed }) => !changed || changed.includes('location'))
    .map(({ at, changed }) => {
      const day = at?.toISOString().slice(0, 10) ?? 'unknown day';
      return changed ? day : `${day} (maybe)`;
    });

const describe = (record, moves) => ({
  campaign: record.slug || String(record._id),
  status: record.isDeleted ? `deleted, was ${record.status}` : record.status,
  address: record.location.address,
  place: record.location.coordinates.join(', '),
  'moves not recorded': findGaps(record).join(', '),
  ...(moves.length > 0 && { moved: moves.join(', ') }),
});

/** Save it, unless somebody moved or approved the campaign meanwhile. */
const save = async ({ _id, location: { coordinates } }) => {
  const { modifiedCount } = await Campaign.collection.updateOne(
    { _id, originalLocation: null, 'location.coordinates': coordinates },
    { $set: { originalLocation: coordinates } },
  );
  return modifiedCount === 1;
};

/** Returns the three lists of the report: { unmoved, moved, unknown }. */
const setOriginalLocations = async ({ fix = false } = {}) => {
  const report = { unmoved: [], moved: [], unknown: [] };
  // Read and written directly, so that no rule of today gets in the way, and
  // a moderator who has the campaign open can still approve it
  const records = Campaign.collection.find({ originalLocation: null });
  for await (const record of records) {
    if (!wasApproved(record)) {
      if (isOld(record)) report.unknown.push(describe(record, []));
      continue;
    }
    if (fix && !(await save(record))) continue;
    const moves = findMoves(record);
    report[moves.length > 0 ? 'moved' : 'unmoved'].push(
      describe(record, moves),
    );
  }
  return report;
};

const shorten = (text) =>
  text?.length > 40 ? `${text.slice(0, 37)}...` : text;

const print = (title, rows) => {
  if (rows.length === 0) return;
  console.log(`\n${title}`);
  console.table(rows.map((row) => ({ ...row, address: shorten(row.address) })));
};

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--fix')) {
    throw new Error('Usage: node scripts/setOriginalLocations.js [--fix]');
  }
  const fix = option === '--fix';

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );

  const { unmoved, moved, unknown } = await setOriginalLocations({ fix });
  print('Not moved, as far as the history shows:', unmoved);
  print(
    'CHECK THESE: the place was changed, so it may not be the original one:',
    moved,
  );
  print(
    'Left alone: nobody can tell if these were ever approved. They get their place at the next approval:',
    unknown,
  );

  const count = unmoved.length + moved.length;
  if (count === 0) console.log('\nNo campaign needs its original place.');
  else if (fix) console.log(`\nSaved the place of ${count} campaign(s).`);
  else {
    console.log(
      `\n${count} campaign(s) need their original place. Nothing was changed. ` +
        'Run again with --fix to save the places above.',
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

module.exports = setOriginalLocations;
