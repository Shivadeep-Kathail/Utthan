/**
 * Every way a campaign can change state, in one place.
 *
 *   pending  → active (approve), rejected (reject)
 *   active   → flagged (flag, or the creator's account was deactivated),
 *              closed (close, ended by the creator, or goal reached),
 *              pending (creator edit)
 *   flagged  → active (reinstate), rejected (reject)
 *   rejected → pending (creator edit)
 *   any      → deleted (delete) → pending (restore), erased (purge)
 *
 * Approving or reinstating a campaign that has already received everything it
 * asked for closes it straight away. Both are refused while the creator's
 * account is deactivated, because nobody would be running the campaign, and to
 * the creator themselves: someone else has to look at it first. When the account
 * was deleted, that is for good.
 *
 * Each change is a single database update that also requires the campaign to
 * still be in the state we checked. If two people act at the same moment, one
 * succeeds and the other gets a 409.
 */
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const Participation = require('../models/participationModel');
const User = require('../models/userModel');
const AppError = require('../utils/appError');
const { DRIVE } = require('../utils/needs');
const live = require('./live');
const notifications = require('./notifications');

const REASON_MIN = 10;
const REASON_MAX = 500;

// How long a payment can still arrive after it was started. Razorpay reports
// one again for 24 hours, and a payment window can be open for a while.
const PAYMENT_WINDOW = 48 * 60 * 60 * 1000;

const TRANSITIONS = {
  approve: { from: ['pending'], to: 'active', done: 'approved' },
  reject: {
    from: ['pending', 'flagged'],
    to: 'rejected',
    done: 'rejected',
    needsReason: true,
  },
  flag: { from: ['active'], to: 'flagged', done: 'flagged', needsReason: true },
  reinstate: { from: ['flagged'], to: 'active', done: 'reinstated' },
  close: { from: ['active'], to: 'closed', done: 'closed' },
};

const conflict = () =>
  new AppError(
    'This campaign was changed by someone else. Reload it and try again.',
    409,
  );

const readReason = (value) => {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
    throw new AppError(
      `Please give a reason between ${REASON_MIN} and ${REASON_MAX} characters.`,
      400,
    );
  }
  return reason;
};

const readReviewedAt = (value) => {
  const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('reviewedAt must be a valid date.', 400);
  }
  return date;
};

const findCampaign = async (id) => {
  const campaign = await Campaign.findById(id).select('+originalLocation');
  if (!campaign) throw new AppError('No campaign found!', 404);
  return campaign;
};

/** Apply the change only if the campaign still matches `expected`. */
const updateIfUnchanged = async (
  expected,
  changes,
  historyEntry,
  session = null,
) => {
  const campaign = await Campaign.findOneAndUpdate(
    expected,
    {
      $set: changes,
      $push: { moderationHistory: { ...historyEntry, at: new Date() } },
    },
    { returnDocument: 'after', runValidators: true, session },
  ).populate('creator', 'name email');

  if (!campaign) throw conflict();
  return campaign;
};

const HAS_ALL_MONEY = { $gte: ['$amountRaised', '$amountNeeded'] };
const HAS_ALL_GOODS = {
  $allElementsTrue: {
    $map: {
      input: '$items',
      in: { $gte: ['$$this.received', '$$this.needed'] },
    },
  },
};

// Has the campaign received everything it asked for? One that looks for people
// is never complete: when it is full, someone can still leave.
const IS_COMPLETE = {
  $or: [
    { type: 'fundraising', $expr: HAS_ALL_MONEY },
    {
      type: 'goods-donation',
      'items.0': { $exists: true },
      $expr: HAS_ALL_GOODS,
    },
    {
      type: DRIVE,
      participantGoal: null,
      amountNeeded: { $ne: null },
      'items.0': { $exists: true },
      $expr: { $and: [HAS_ALL_MONEY, HAS_ALL_GOODS] },
    },
  ],
};

/**
 * Close a campaign that has received everything it asked for. Returns the
 * closed campaign, or null when there was nothing to close.
 *
 * Only an active one: a payment can finish after a campaign was flagged or
 * sent back for review, and closing it then would make it public again.
 */
const closeIfComplete = (id, session = null) =>
  Campaign.findOneAndUpdate(
    { _id: id, status: 'active', ...IS_COMPLETE },
    { status: 'closed' },
    { session, returnDocument: 'after' },
  ).populate('creator', 'name email');
exports.closeIfComplete = closeIfComplete;

/**
 * Refuse to make a campaign public when its creator's account is deactivated.
 *
 * Writing to the creator makes this conflict with a deactivation at the same
 * moment. MongoDB then retries the second one, which sees the result of the
 * first: either this is refused, or the campaign is hidden again.
 */
const requireActiveCreator = async (creatorId, done, session) => {
  const { matchedCount } = await User.updateOne(
    { _id: creatorId, ...User.ACTIVE },
    { $inc: { campaignLock: 1 } },
    { session, timestamps: false },
  );
  if (matchedCount === 0) {
    const isErased = await User.exists({
      _id: creatorId,
      erasedAt: { $ne: null },
    }).session(session);
    if (isErased) {
      throw new AppError(
        `The creator's account was deleted, so this campaign cannot be ${done} any more.`,
        409,
      );
    }
    throw new AppError(
      `The creator's account is deactivated, so this campaign cannot be ${done}. An admin has to recover the account first.`,
      409,
    );
  }
};

/**
 * Approve, reject, flag, reinstate or close a campaign.
 *
 * `reviewedAt` is the updatedAt of the version the moderator looked at. When
 * given, the action is refused if the campaign was edited since, so content
 * nobody has reviewed can't go live.
 */
exports.moderate = async (action, id, userId, { reason, reviewedAt } = {}) => {
  const { from, to, done, needsReason } = TRANSITIONS[action];
  const entry = { action, to, by: userId };
  if (needsReason) entry.reason = readReason(reason);

  const expected = { _id: id, isDeleted: false };
  if (reviewedAt !== undefined) expected.updatedAt = readReviewedAt(reviewedAt);

  const campaign = await findCampaign(id);
  if (campaign.isDeleted) {
    throw new AppError(`A deleted campaign cannot be ${done}.`, 409);
  }
  if (!from.includes(campaign.status)) {
    throw new AppError(
      `Only ${from.join(' or ')} campaigns can be ${done}.`,
      409,
    );
  }

  const goesLive = to === 'active';
  if (goesLive && campaign.creator.equals(userId)) {
    throw new AppError(
      `Your own campaign has to be ${done} by another moderator or admin.`,
      403,
    );
  }

  const changes = { status: to };
  if (action === 'approve' && !campaign.originalLocation) {
    // Its creator can only move it near this place, see campaignPlace.js. If
    // they moved it a moment ago, somebody has to look at it again
    const coordinates = [...campaign.location.coordinates];
    changes.originalLocation = coordinates;
    expected['location.coordinates'] = coordinates;
  }

  const { updated, closed } = await mongoose.connection.transaction(
    async (session) => {
      if (goesLive) await requireActiveCreator(campaign.creator, done, session);
      return {
        updated: await updateIfUnchanged(
          { ...expected, status: campaign.status },
          changes,
          { ...entry, from: campaign.status },
          session,
        ),
        closed: goesLive ? await closeIfComplete(id, session) : null,
      };
    },
  );
  live.campaignChanged(updated._id);

  await notifications.campaignModerated(action, updated, entry.reason);
  if (closed) await notifications.goalReached(closed);
  return closed ?? updated;
};

/**
 * The creator ends their own campaign, for example after the event. Nobody can
 * open it again. What was promised stays: open pledges can still be collected,
 * and a payment that is on its way still counts.
 */
exports.end = async (campaign, userId) => {
  if (campaign.status !== 'active') {
    throw new AppError('Only active campaigns can be ended.', 409);
  }
  const ended = await updateIfUnchanged(
    { _id: campaign._id, isDeleted: false, status: 'active' },
    { status: 'closed' },
    { action: 'close', from: 'active', to: 'closed', by: userId },
  );
  live.campaignChanged(ended._id);
  await notifications.campaignEnded(ended);
  return ended;
};

exports.softDelete = async (id, userId) => {
  const campaign = await findCampaign(id);
  if (campaign.isDeleted) {
    throw new AppError('Campaign is already deleted.', 409);
  }

  return updateIfUnchanged(
    { _id: id, isDeleted: false, status: campaign.status },
    { isDeleted: true, deletedAt: new Date(), deletedBy: userId },
    { action: 'delete', from: campaign.status, to: 'deleted', by: userId },
  );
};

exports.restore = async (id, userId) => {
  const campaign = await findCampaign(id);
  if (!campaign.isDeleted) {
    throw new AppError('Only deleted campaigns can be restored.', 409);
  }

  return updateIfUnchanged(
    { _id: id, isDeleted: true },
    { isDeleted: false, deletedAt: null, deletedBy: null, status: 'pending' },
    { action: 'restore', from: 'deleted', to: 'pending', by: userId },
  );
};

/**
 * Erase a deleted campaign for good, unless money was or may still be given.
 *
 * A payment writes to its campaign, so one at the same moment conflicts with
 * this. MongoDB then retries the second one, which sees the first.
 */
exports.purge = (id) =>
  mongoose.connection.transaction(async (session) => {
    const campaign = await Campaign.findById(id).session(session);
    if (!campaign) throw new AppError('No campaign found!', 404);
    if (!campaign.isDeleted) {
      throw new AppError(
        'Only deleted campaigns can be permanently deleted.',
        409,
      );
    }

    const hasDonation = (filter) =>
      Donation.exists({ campaign: campaign._id, ...filter }).session(session);
    if (await hasDonation({ status: { $in: ['captured', 'refunded'] } })) {
      throw new AppError(
        'This campaign has received donations, so its record must be kept.',
        409,
      );
    }
    const started = { $gt: new Date(Date.now() - PAYMENT_WINDOW) };
    if (await hasDonation({ createdAt: started })) {
      throw new AppError(
        'Someone may still be paying for this campaign. Please try again in two days.',
        409,
      );
    }

    // Restoring it at the same moment conflicts as well
    await Campaign.deleteOne({ _id: campaign._id }, { session });
    // Donations and pledges stay in the lists of the people who made them
    await Participation.deleteMany({ campaign: campaign._id }, { session });
  });

/**
 * Hide a user's live campaigns when their account is deactivated, so nobody
 * gives to a campaign that has no one running it. Runs inside the caller's
 * transaction. Returns the campaigns it has hidden.
 */
exports.flagCampaignsOf = async (creatorId, userId, reason, session) => {
  const live = { creator: creatorId, status: 'active', isDeleted: false };
  const campaigns = await Campaign.find(live).session(session);
  await Campaign.updateMany(
    live,
    {
      $set: { status: 'flagged' },
      $push: {
        moderationHistory: {
          action: 'flag',
          from: 'active',
          to: 'flagged',
          reason,
          by: userId,
          at: new Date(),
        },
      },
    },
    { session },
  );
  return campaigns;
};

/**
 * The reason a campaign is currently rejected or flagged, for its creator.
 * Needs a campaign loaded with moderationHistory.
 */
exports.currentReason = (campaign) => {
  if (!['rejected', 'flagged'].includes(campaign.status)) return null;
  const entry = campaign.moderationHistory?.findLast(
    ({ to }) => to === campaign.status,
  );
  return entry?.reason ?? null;
};
