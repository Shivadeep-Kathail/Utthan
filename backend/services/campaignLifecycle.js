/**
 * Every way a campaign can change state, in one place.
 *
 *   pending  → active (approve), rejected (reject)
 *   active   → flagged (flag, or the creator's account was deactivated),
 *              closed (close, or goal reached), pending (creator edit)
 *   flagged  → active (reinstate), rejected (reject)
 *   rejected → pending (creator edit)
 *   any      → deleted (delete) → pending (restore)
 *
 * Approving or reinstating a campaign that has already received everything it
 * asked for closes it straight away.
 *
 * Each change is a single database update that also requires the campaign to
 * still be in the state we checked. If two people act at the same moment, one
 * succeeds and the other gets a 409.
 */
const Campaign = require('../models/campaignModel');
const AppError = require('../utils/appError');
const live = require('./live');
const notifications = require('./notifications');

const REASON_MIN = 10;
const REASON_MAX = 500;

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
  const campaign = await Campaign.findById(id);
  if (!campaign) throw new AppError('No campaign found!', 404);
  return campaign;
};

/** Apply the change only if the campaign still matches `expected`. */
const updateIfUnchanged = async (expected, changes, historyEntry) => {
  const campaign = await Campaign.findOneAndUpdate(
    expected,
    {
      $set: changes,
      $push: { moderationHistory: { ...historyEntry, at: new Date() } },
    },
    { returnDocument: 'after', runValidators: true },
  ).populate('creator', 'name email');

  if (!campaign) throw conflict();
  return campaign;
};

// Has the campaign received everything it asked for? A participation campaign
// is never complete: when it is full, someone can still leave.
const IS_COMPLETE = {
  $or: [
    {
      type: 'fundraising',
      $expr: { $gte: ['$amountRaised', '$amountNeeded'] },
    },
    {
      type: 'goods-donation',
      'items.0': { $exists: true },
      $expr: {
        $allElementsTrue: {
          $map: {
            input: '$items',
            in: { $gte: ['$$this.received', '$$this.needed'] },
          },
        },
      },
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

  const updated = await updateIfUnchanged(
    { ...expected, status: campaign.status },
    { status: to },
    { ...entry, from: campaign.status },
  );
  const closed = to === 'active' ? await closeIfComplete(id) : null;
  live.campaignChanged(updated._id);

  await notifications.campaignModerated(action, updated, entry.reason);
  if (closed) await notifications.goalReached(closed);
  return closed ?? updated;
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
