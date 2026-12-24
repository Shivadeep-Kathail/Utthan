/**
 * Approve campaigns from the terminal, as one of your moderators or admins.
 *
 *   node scripts/approveCampaign.js <slug> <email>   one campaign
 *   node scripts/approveCampaign.js --all <email>    all that await review
 *
 * <email> is the account that approves them. This follows the same rules as
 * the website: only campaigns that are waiting for review can be approved, and
 * not by the person who made them. It is recorded in the campaign's history,
 * and the creator is notified.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const User = require('../models/userModel');
const { moderate } = require('../services/campaignLifecycle');

const findModerator = async (email) => {
  const moderator = await User.findOne({
    email: email.toLowerCase(),
    role: { $in: ['moderator', 'admin'] },
    ...User.ACTIVE,
  });
  if (!moderator) {
    throw new Error(`"${email}" is not an active moderator or admin.`);
  }
  return moderator;
};

const findCampaigns = async (slug) => {
  if (slug === '--all') {
    return Campaign.find({ status: 'pending', isDeleted: false }).sort(
      'createdAt',
    );
  }
  const campaign = await Campaign.findOne({ slug });
  if (!campaign) throw new Error(`No campaign found with slug "${slug}".`);
  return [campaign];
};

/**
 * Returns what happened to each campaign: its new { slug, status }, or
 * { slug, refused } with the reason.
 */
const approveCampaigns = async (which, email) => {
  const moderator = await findModerator(email);
  const results = [];
  for (const { _id, slug } of await findCampaigns(which)) {
    try {
      const { status } = await moderate('approve', _id, moderator._id);
      results.push({ slug, status });
    } catch (err) {
      if (!err.isOperational) throw err;
      results.push({ slug, refused: err.message });
    }
  }
  return results;
};

const main = async () => {
  const [which, email, ...rest] = process.argv.slice(2);
  if (!which || !email || rest.length > 0) {
    throw new Error(
      'Usage: node scripts/approveCampaign.js <slug> <email>\n' +
        '       node scripts/approveCampaign.js --all <email>\n' +
        '<email> is the moderator or admin who approves.',
    );
  }

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );

  const results = await approveCampaigns(which, email);
  if (results.length === 0) console.log('No campaign is waiting for review.');
  results.forEach(({ slug, status, refused }) => {
    if (refused) console.error(`✘ ${slug}: ${refused}`);
    else console.log(`✔ ${slug} is now ${status}.`);
  });
  if (results.some(({ refused }) => refused)) process.exitCode = 1;
};

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = approveCampaigns;
