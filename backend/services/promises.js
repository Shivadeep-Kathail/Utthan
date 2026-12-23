/**
 * What people have promised to campaigns, and what happens to it when their
 * account is closed: open pledges, and places in participation campaigns.
 */
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const User = require('../models/userModel');
const AppError = require('../utils/appError');

/**
 * Refuse a new promise from an account that was closed since the request was
 * let in. Runs inside the caller's transaction.
 *
 * Writing to the account makes this conflict with closing it at the same
 * moment. MongoDB then retries the second one, which sees the result of the
 * first: either this is refused, or releaseAllOf finds the new promise.
 */
exports.requireActive = async (userId, session) => {
  const { matchedCount } = await User.updateOne(
    { _id: userId, ...User.ACTIVE },
    { $inc: { campaignLock: 1 } },
    { session, timestamps: false },
  );
  if (matchedCount === 0) {
    throw new AppError(
      'The user belonging to this token no longer exists.',
      401,
    );
  }
};

/**
 * The open pledges of a user, and their places in campaigns that aren't
 * closed. Who took part in a closed campaign stays on record.
 */
const findAllOf = async (userId, session = null) => {
  const [pledges, joined] = [
    await GoodsDonation.find({ donor: userId, status: 'pledged' }).session(
      session,
    ),
    await Participation.find({ participant: userId }).session(session),
  ];
  const closed = await Campaign.distinct('_id', {
    _id: { $in: joined.map(({ campaign }) => campaign) },
    status: 'closed',
  }).session(session);
  const isClosed = new Set(closed.map(String));
  return {
    pledges,
    places: joined.filter(({ campaign }) => !isClosed.has(String(campaign))),
  };
};
exports.findAllOf = findAllOf;

/**
 * Give back everything a user has promised, so others can have it. Runs
 * inside the caller's transaction. Returns what was given back.
 */
exports.releaseAllOf = async (userId, session) => {
  const { pledges, places } = await findAllOf(userId, session);
  await GoodsDonation.updateMany(
    { _id: { $in: pledges.map(({ _id }) => _id) } },
    { status: 'cancelled' },
    { session },
  );
  await Participation.deleteMany(
    { _id: { $in: places.map(({ _id }) => _id) } },
    { session },
  );
  await Campaign.updateMany(
    { _id: { $in: places.map(({ campaign }) => campaign) } },
    { $inc: { participantCount: -1 } },
    { session, timestamps: false },
  );
  return { pledges, places };
};
