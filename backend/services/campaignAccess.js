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

/**
 * May people who joined it see when and where it takes place? They may while
 * a live campaign is reviewed again, but not after it was found wanting: it was
 * flagged or rejected, and is maybe reviewed again since then, or was deleted.
 *
 * Needs a campaign loaded with moderationHistory. Never send that to them.
 */
exports.canParticipantSee = ({ isDeleted, status, moderationHistory }) => {
  if (isDeleted) return false;
  if (status !== 'pending') return PUBLIC_STATUSES.includes(status);
  // An admin's edit of a pending campaign is in there too, but moves nothing
  const move = moderationHistory?.findLast(
    ({ from, to }) => to === 'pending' && from !== to,
  );
  return move?.from === 'active';
};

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
