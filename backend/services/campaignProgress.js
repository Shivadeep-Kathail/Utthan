/**
 * How far a campaign is: public totals only, and nothing about who gave.
 */
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const { asksFor } = require('../utils/needs');

/** Items are compared by this, so "Rice" and "rice " are the same. */
const toKey = (name) => name.trim().toLowerCase();
exports.toKey = toKey;

/**
 * Open pledges per item for each of these campaigns, as a Map: campaign id →
 * Map: lower-case name → quantity. `except` is a pledge that doesn't count.
 */
const countPledgedFor = async (
  campaignIds,
  { except, session = null } = {},
) => {
  const rows = await GoodsDonation.aggregate([
    {
      $match: {
        campaign: { $in: campaignIds },
        status: 'pledged',
        ...(except && { _id: { $ne: except } }),
      },
    },
    { $unwind: '$items' },
    {
      $group: {
        _id: { campaign: '$campaign', item: '$items.item' },
        quantity: { $sum: '$items.quantity' },
      },
    },
  ]).session(session);

  // Not lower-cased by MongoDB, which only knows the letters A to Z
  const campaigns = new Map(
    campaignIds.map((id) => [id.toString(), new Map()]),
  );
  for (const { _id, quantity } of rows) {
    const totals = campaigns.get(_id.campaign.toString());
    const key = toKey(_id.item);
    totals.set(key, quantity + (totals.get(key) ?? 0));
  }
  return campaigns;
};
exports.countPledgedFor = countPledgedFor;

/** The same for one campaign: a Map from lower-case name → quantity. */
const countPledged = async (campaignId, options) =>
  (await countPledgedFor([campaignId], options)).get(campaignId.toString());
exports.countPledged = countPledged;

/**
 * The items of a goods campaign, each with what is pledged but not collected.
 * Shows donors what is really left, not only what hasn't arrived yet.
 */
const listItems = async (campaign) => {
  const pledged = await countPledged(campaign._id);
  return campaign.items.map(({ name, needed, received, unit }) => ({
    name,
    needed,
    received,
    ...(unit && { unit }),
    pledged: pledged.get(toKey(name)) ?? 0,
  }));
};
exports.listItems = listItems;

/** Find a campaign that everyone may see. Otherwise null. */
const findPublic = (filter) =>
  Campaign.findOne({
    ...filter,
    isDeleted: false,
    status: { $in: Campaign.PUBLIC_STATUSES },
  });
exports.findPublic = findPublic;

/** The totals of a campaign at this moment, or null when it isn't public. */
exports.read = async (campaignId) => {
  const campaign = await findPublic({ _id: campaignId });
  if (!campaign) return null;

  const { slug, status, amountRaised, participantCount } = campaign;
  return {
    slug,
    status,
    ...(asksFor(campaign, 'money') && { amountRaised }),
    ...(asksFor(campaign, 'people') && { participantCount }),
    ...(asksFor(campaign, 'goods') && { items: await listItems(campaign) }),
  };
};
