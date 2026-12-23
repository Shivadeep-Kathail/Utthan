/**
 * Repair records that older versions of the app stored in a wrong form.
 *
 *   node scripts/repairData.js          only report (changes nothing)
 *   node scripts/repairData.js --fix    also save the corrections
 *
 *   Images   http://localhost:8080/uploads/a.png  →  /uploads/a.png
 *   Text     Food &lt;3                          →  Food <3
 *   Slugs    missing, empty or reserved ones      →  made from the title
 *
 * Older versions also removed "$" and line breaks from text. Nothing in the
 * database shows where they were, so those can't be put back.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const User = require('../models/userModel');
const { createSlug, isReserved } = require('../utils/slug');

const repairText = (text) =>
  text.replaceAll('&lt;', '<').replaceAll('&gt;', '>');

const repairImage = (address) =>
  address.replace(
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/uploads\/)/i,
    '',
  );

// Which fields of each collection to look at. "*" stands for every position
// in a list.
const FIELDS = [
  [User, { text: ['name'], image: ['image'] }],
  [
    Campaign,
    {
      text: [
        'title',
        'description',
        'location.address',
        'location.description',
        'items.*.name',
        'moderationHistory.*.reason',
        'payoutDetails.accountHolderName',
      ],
      image: ['coverImage', 'images.*'],
    },
  ],
  [GoodsDonation, { text: ['address', 'items.*.item'], image: [] }],
];

/** Find the text at a path such as "items.*.name", as [exact path, text]. */
const readPath = (value, [key, ...rest], at = []) => {
  if (key === undefined) {
    return typeof value === 'string' ? [[at.join('.'), value]] : [];
  }
  if (value === null || typeof value !== 'object') return [];
  const keys = key === '*' ? Object.keys(value) : [key];
  return keys.flatMap((k) => readPath(value[k], rest, [...at, k]));
};

/** What has to change in one record: [{ field, before, after }] */
const findRepairs = (record, { text, image }) => {
  const check = (paths, repair) =>
    paths
      .flatMap((p) => readPath(record, p.split('.')))
      .map(([field, before]) => ({ field, before, after: repair(before) }))
      .filter(({ before, after }) => before !== after);
  return [...check(text, repairText), ...check(image, repairImage)];
};

/** Save the changes, unless somebody changed the same fields meanwhile. */
const save = (Model, _id, repairs) =>
  Model.collection.updateOne(
    {
      _id,
      ...Object.fromEntries(repairs.map((r) => [r.field, r.before])),
    },
    { $set: Object.fromEntries(repairs.map((r) => [r.field, r.after])) },
  );

const isPrivate = (field) => field.startsWith('payoutDetails.');

const repairData = async ({ fix = false } = {}) => {
  const report = [];

  for (const [Model, fields] of FIELDS) {
    // Read and written directly, so that no rule of today gets in the way
    for await (const record of Model.collection.find()) {
      const repairs = findRepairs(record, fields);

      if (Model === Campaign && (!record.slug || isReserved(record.slug))) {
        const title = repairText(record.title ?? '');
        repairs.push({
          field: 'slug',
          before: record.slug ?? null, // null also matches a missing field
          after: await createSlug(title, (slug) => Campaign.exists({ slug })),
        });
      }
      if (repairs.length === 0) continue;

      if (fix) {
        const { modifiedCount } = await save(Model, record._id, repairs);
        if (modifiedCount === 0) continue;
      }
      report.push(
        ...repairs.map((repair) => ({
          record: `${Model.modelName} ${record._id}`,
          ...repair,
          ...(isPrivate(repair.field) && {
            before: '(hidden)',
            after: '(hidden)',
          }),
        })),
      );
    }
  }
  return report;
};

const shorten = (text) =>
  text?.length > 60 ? `${text.slice(0, 57)}...` : text;

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--fix')) {
    throw new Error('Usage: node scripts/repairData.js [--fix]');
  }
  const fix = option === '--fix';

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );

  const report = await repairData({ fix });
  if (report.length === 0) {
    console.log('Nothing to repair.');
    return;
  }
  console.table(
    report.map((row) => ({
      ...row,
      before: shorten(row.before),
      after: shorten(row.after),
    })),
  );
  console.log(
    fix
      ? `Repaired ${report.length} field(s).`
      : `${report.length} field(s) need a repair. Nothing was changed. ` +
          'Run again with --fix to save the corrections.',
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

module.exports = repairData;
