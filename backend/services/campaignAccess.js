/**
 * Who may know that a campaign exists.
 *
 * Until it is approved, and while it is flagged or rejected, only its creator
 * and the moderation team. Everyone else gets the same answer as for a
 * campaign that was never there.
 */
const Campaign = require('../models/campaignModel');
const AppError = require('../utils/appError');

const { PUBLIC_STATUSES } = Campaign;

/** `user` is missing for logged-out visitors. */
const canSee = (campaign, user) =>
  PUBLIC_STATUSES.includes(campaign.status) ||
  ['admin', 'moderator'].includes(user?.role) ||
  // The creator is missing when their account was erased
  Boolean(user && campaign.creator?._id.equals(user._id));
exports.canSee = canSee;

const notFound = () => new AppError('No campaign found', 404);
exports.notFound = notFound;

/** The campaign at this address, or a 404. */
exports.findVisible = async (slug, user, { select, session = null } = {}) => {
  const campaign = await Campaign.findOne(
    { slug, isDeleted: false },
    select,
  ).session(session);
  if (!campaign || !canSee(campaign, user)) throw notFound();
  return campaign;
};
