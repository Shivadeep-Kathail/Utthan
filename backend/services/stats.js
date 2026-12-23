/**
 * The numbers on the home page and at the top of the admin panel.
 *
 * They are counted from the donations, pledges and participations themselves,
 * not from the totals on each campaign. Money that was paid and items that were
 * collected always count, even if their campaign was removed since.
 */
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const cached = require('../utils/cached');
const { startOfWeek, startOfMonth } = require('../utils/indiaTime');

const FIVE_MINUTES = 5 * 60 * 1000;

/** The total of an aggregation that ends in one number, or in nothing. */
const readTotal = ([row]) => row?.total ?? 0;

const sumPaid = async (match = {}) =>
  readTotal(
    await Donation.aggregate([
      { $match: { ...match, status: 'captured' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  );

const sumCollectedItems = async () =>
  readTotal(
    await GoodsDonation.aggregate([
      { $match: { status: 'collected' } },
      { $unwind: '$items' },
      { $group: { _id: null, total: { $sum: '$items.quantity' } } },
    ]),
  );

/** Someone who joined several campaigns is still one person. */
const countParticipants = async () =>
  readTotal(
    await Participation.aggregate([
      {
        $lookup: {
          from: Campaign.collection.name,
          localField: 'campaign',
          foreignField: '_id',
          as: 'campaign',
        },
      },
      {
        $match: {
          'campaign.isDeleted': false,
          'campaign.status': { $in: Campaign.PUBLIC_STATUSES },
        },
      },
      { $group: { _id: '$participant' } },
      { $count: 'total' },
    ]),
  );

const countCampaigns = (match) =>
  Campaign.countDocuments({ ...match, isDeleted: false });

const countPublicStats = async () => {
  const [amountRaised, activeCampaigns, participants, itemsCollected] =
    await Promise.all([
      sumPaid(),
      countCampaigns({ status: 'active' }),
      countParticipants(),
      sumCollectedItems(),
    ]);
  return { amountRaised, activeCampaigns, participants, itemsCollected };
};
exports.countPublicStats = countPublicStats;

/** The same, at most five minutes old. For the home page, which anyone opens. */
exports.getPublicStats = cached(countPublicStats, FIVE_MINUTES);

/** Always counted again, so a moderator sees the effect of their last action. */
exports.countAdminStats = async () => {
  const now = new Date();
  const [awaitingReview, flagged, newThisWeek, raisedThisMonth] =
    await Promise.all([
      countCampaigns({ status: 'pending' }),
      countCampaigns({ status: 'flagged' }),
      countCampaigns({ createdAt: { $gte: startOfWeek(now) } }),
      sumPaid({ paidAt: { $gte: startOfMonth(now) } }),
    ]);
  return { awaitingReview, flagged, newThisWeek, raisedThisMonth };
};
