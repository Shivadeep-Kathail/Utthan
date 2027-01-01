/**
 * Where the personal data of somebody is, and how all of it is erased.
 *
 * Their account stays as an empty record. What they gave, pledged and started
 * still points to it, so the totals of campaigns stay right, but nothing says
 * any more who it was. What stays is only what they wrote in the texts of
 * their campaigns, and their name in notifications that others already have.
 *
 * Something new that belongs to a person, such as another field of a campaign,
 * has to be added here. tests/erase.test.js searches the whole database.
 */
const { randomUUID } = require('crypto');
const AiUse = require('../models/aiUseModel');
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Notification = require('../models/notificationModel');
const User = require('../models/userModel');
const AppError = require('../utils/appError');
const contact = require('../utils/contact');

// What a campaign has to pay or reach its organiser
const CAMPAIGN_FIELDS = ['payoutDetails', ...contact.FIELDS];

/** What is left of an account. Everything that isn't in here is gone. */
const toEmptyRecord = ({ _id, createdAt, deletedAt, deletedBy }) => {
  const now = new Date();
  return {
    name: 'Deleted user',
    // Every account needs another one. Nobody can have an address at .invalid
    email: `${randomUUID()}@deleted.invalid`,
    role: 'user',
    isDeleted: true,
    deletedAt: deletedAt ?? now,
    deletedBy: deletedBy ?? _id,
    erasedAt: now,
    createdAt,
    updatedAt: now,
  };
};

/**
 * Erase everything about this user. Runs inside the caller's transaction, so
 * it is done completely or not at all. Returns the empty record.
 */
exports.eraseAllOf = async (user, session) => {
  // updatedAt stays as it is: it tells moderators when the content changed
  const options = { session, timestamps: false };
  await Campaign.updateMany(
    { creator: user._id },
    { $unset: Object.fromEntries(CAMPAIGN_FIELDS.map((field) => [field, 1])) },
    options,
  );
  await GoodsDonation.updateMany(
    { donor: user._id },
    { $unset: { address: 1 } },
    options,
  );
  await Notification.deleteMany({ recipient: user._id }, { session });
  await AiUse.deleteMany({ user: user._id }, { session });

  // Replaced and not updated, so that no field can be forgotten
  return User.findOneAndReplace({ _id: user._id }, toEmptyRecord(user), {
    ...options,
    returnDocument: 'after',
  });
};

/** Does one of these changes to a campaign say something about its creator? */
exports.isPersonal = (fields) =>
  fields.some((field) => CAMPAIGN_FIELDS.includes(field));

/**
 * Refuse to save payout or contact details for a creator who was erased since
 * the request was let in. Runs inside the caller's transaction, and makes it
 * wait for erasing in the same way as requireActive in promises.js.
 */
exports.requireNotErased = async (creatorId, session) => {
  const { matchedCount } = await User.updateOne(
    { _id: creatorId, ...User.NOT_ERASED },
    { $inc: { campaignLock: 1 } },
    { session, timestamps: false },
  );
  if (matchedCount === 0) {
    throw new AppError(
      "The creator's account was deleted, so payout and contact details can't be saved any more.",
      409,
    );
  }
};
