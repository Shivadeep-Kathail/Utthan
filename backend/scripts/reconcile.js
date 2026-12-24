/**
 * Compare the totals stored on each campaign with the donations, participants
 * and collected pledges they should add up to.
 *
 *   node scripts/reconcile.js          only report (changes nothing)
 *   node scripts/reconcile.js --fix    also correct the stored totals
 *
 * The donations, participants and pledges themselves are never changed.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const { closeIfComplete } = require('../services/campaignLifecycle');
const { listNeeds } = require('../utils/needs');

const toKey = (name) => name.trim().toLowerCase();

const countMoney = async ({ _id }, session) => {
  const [paid] = await Donation.aggregate([
    { $match: { campaign: _id, status: 'captured' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]).session(session);
  return { amountRaised: paid?.total ?? 0 };
};

const countPeople = async ({ _id }, session) => ({
  participantCount: await Participation.countDocuments({
    campaign: _id,
  }).session(session),
});

const countGoods = async ({ _id, items }, session) => {
  const pledges = await GoodsDonation.find({
    campaign: _id,
    status: 'collected',
  }).session(session);
  const collected = new Map();
  for (const { item, quantity } of pledges.flatMap((p) => p.items)) {
    collected.set(toKey(item), (collected.get(toKey(item)) ?? 0) + quantity);
  }
  const totals = {};
  items.forEach(({ name }, index) => {
    totals[`items.${index}.received`] = collected.get(toKey(name)) ?? 0;
    // If an old campaign lists a name twice, only the first one counts
    collected.delete(toKey(name));
  });
  return totals;
};

const COUNT = { money: countMoney, goods: countGoods, people: countPeople };

/** What the records of one campaign add up to, as { field: total }. */
const countRecords = async (campaign, session) => {
  const totals = {};
  // One after the other: a transaction can't do two things at once
  for (const need of listNeeds(campaign)) {
    Object.assign(totals, await COUNT[need](campaign, session));
  }
  return totals;
};

const labelOf = (campaign, field) => {
  const [, index] = field.match(/^items\.(\d+)\./) ?? [];
  return index ? `received ${campaign.items[index].name}` : field;
};

/** Check one campaign, and correct it when `fix` is true. */
const reconcileCampaign = (id, fix) =>
  // In a transaction, so a payment arriving right now can't be lost
  mongoose.connection.transaction(async (session) => {
    const campaign = await Campaign.findById(id).session(session);
    if (!campaign) return [];

    const actual = await countRecords(campaign, session);
    const wrong = Object.entries(actual).filter(
      ([field, total]) => (campaign.get(field) ?? 0) !== total,
    );
    if (wrong.length === 0) return [];

    if (fix) {
      await Campaign.updateOne(
        { _id: id },
        { $set: Object.fromEntries(wrong) },
        { session, timestamps: false },
      );
      await closeIfComplete(id, session);
    }
    return wrong.map(([field, total]) => ({
      campaign: campaign.slug,
      status: campaign.status,
      field: labelOf(campaign, field),
      stored: campaign.get(field) ?? 0,
      actual: total,
    }));
  });

const reconcile = async ({ fix = false } = {}) => {
  const differences = [];
  for (const { _id } of await Campaign.find().select('_id').lean()) {
    differences.push(...(await reconcileCampaign(_id, fix)));
  }
  return differences;
};

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--fix')) {
    throw new Error('Usage: node scripts/reconcile.js [--fix]');
  }
  const fix = option === '--fix';

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );

  const differences = await reconcile({ fix });
  if (differences.length === 0) {
    console.log('Every total is correct.');
    return;
  }
  console.table(differences);
  console.log(
    fix
      ? `Corrected ${differences.length} total(s).`
      : `${differences.length} total(s) are wrong. Nothing was changed. ` +
          'Run again with --fix to correct them.',
  );
  if (differences.some((d) => d.status === 'closed' && d.stored > d.actual)) {
    console.log(
      'Some closed campaigns received less than their total said, so they ' +
        'may have closed too early. They stay closed.',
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

module.exports = reconcile;
