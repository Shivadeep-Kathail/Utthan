/**
 * Pledges of goods, from the promise to the pick-up.
 *
 *   pledged → collected (by the campaign's creator) or cancelled (by the donor)
 *
 * What is still available = needed − received − open pledges. Creating,
 * editing and collecting run in a transaction that also writes to the
 * campaign, so two of them for the same campaign conflict. MongoDB then
 * retries the second one, which sees the result of the first.
 */
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const AppError = require('../utils/appError');
const { ADDRESS, getMessage } = require('../utils/maxLength');
const { closeIfComplete } = require('./campaignLifecycle');
const { countPledged, toKey } = require('./campaignProgress');
const { findVisible } = require('./campaignAccess');
const live = require('./live');
const notifications = require('./notifications');

/**
 * Check the items of a request and add up the ones listed twice.
 * Returns a Map: lower-case name → { item, quantity }.
 */
const readItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Please list at least one item.', 400);
  }

  const totals = new Map();
  for (const entry of items) {
    if (typeof entry?.item !== 'string' || !entry.item.trim()) {
      throw new AppError('Each item needs a name.', 400);
    }
    const { item, quantity } = entry;
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new AppError(
        `The quantity of ${item.trim()} must be a whole number, at least 1.`,
        400,
      );
    }
    const key = toKey(item);
    totals.set(key, {
      item: item.trim(),
      quantity: quantity + (totals.get(key)?.quantity ?? 0),
    });
  }
  return totals;
};

const readAddress = (address) => {
  if (typeof address !== 'string' || !address.trim()) {
    throw new AppError('Please give an address for the collection.', 400);
  }
  if (address.trim().length > ADDRESS) {
    throw new AppError(getMessage('The address', ADDRESS), 400);
  }
  return address.trim();
};

const readCollectionDate = (value) => {
  const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(date.getTime()) || date <= new Date()) {
    throw new AppError(
      'Preferred collection date must be a valid future date.',
      400,
    );
  }
  return date;
};

const requireOpen = (campaign) => {
  if (!campaign) throw new AppError('Campaign not found.', 404);
  if (campaign.status !== 'active') {
    throw new AppError('This campaign is not accepting donations.', 400);
  }
};

const findCampaignItem = (campaign, name) =>
  campaign.items.find((item) => toKey(item.name) === toKey(name));

/**
 * Set aside items for a pledge. Returns them with the names the campaign
 * uses, or throws when there aren't enough left. `except` is the pledge being
 * edited, whose own quantity must not count against it.
 */
const reserve = async (campaign, totals, session, except) => {
  // Changes nothing visible, but makes simultaneous pledges conflict
  await Campaign.updateOne(
    { _id: campaign._id },
    { $inc: { pledgeLock: 1 } },
    { session, timestamps: false },
  );

  const pledged = await countPledged(campaign._id, { except, session });
  return [...totals].map(([key, { item, quantity }]) => {
    const wanted = findCampaignItem(campaign, item);
    if (!wanted) {
      throw new AppError(`"${item}" is not required by this campaign.`, 400);
    }
    const available = wanted.needed - wanted.received - (pledged.get(key) ?? 0);
    if (quantity > available) {
      throw new AppError(
        available >= 1
          ? `Only ${Math.floor(available)} ${wanted.name} can still be pledged.`
          : `${wanted.name} has been fully pledged by others.`,
        400,
      );
    }
    return { item: wanted.name, quantity };
  });
};

exports.create = async (slug, donor, body) => {
  const totals = readItems(body?.items);
  const address = readAddress(body.address);
  const preferredCollectionDate = readCollectionDate(
    body.preferredCollectionDate,
  );

  const pledge = await mongoose.connection.transaction(async (session) => {
    const campaign = await findVisible(slug, donor, { session });
    requireOpen(campaign);
    if (campaign.type !== 'goods-donation') {
      throw new AppError(
        'Goods donations can only be made to goods-donation campaigns.',
        400,
      );
    }
    if (campaign.creator.equals(donor._id)) {
      throw new AppError('You cannot pledge to your own campaign.', 400);
    }

    const [created] = await GoodsDonation.create(
      [
        {
          donor: donor._id,
          campaign: campaign._id,
          address,
          items: await reserve(campaign, totals, session),
          preferredCollectionDate,
        },
      ],
      { session },
    );
    return created;
  });

  live.campaignChanged(pledge.campaign);
  await notifications.pledgeCreated(pledge);
  return pledge;
};

const findPledge = async (id, session = null) => {
  const pledge = await GoodsDonation.findById(id).session(session);
  if (!pledge) throw new AppError('Donation not found.', 404);
  return pledge;
};

const requireDonor = (pledge, userId, action) => {
  if (!pledge.donor.equals(userId)) {
    throw new AppError(`You can only ${action} your own goods donation.`, 403);
  }
};

const requirePledged = (pledge, action) => {
  if (pledge.status !== 'pledged') {
    throw new AppError(
      `This pledge was already ${pledge.status}, so it cannot be ${action}.`,
      409,
    );
  }
};

/** Change the address, items or date. Fields left out stay as they are. */
exports.update = async (id, donorId, body) => {
  const updated = await mongoose.connection.transaction(async (session) => {
    const { address, items, preferredCollectionDate } = body ?? {};
    const pledge = await findPledge(id, session);
    requireDonor(pledge, donorId, 'update');
    requirePledged(pledge, 'updated');

    const campaign = await Campaign.findOne({
      _id: pledge.campaign,
      isDeleted: false,
    }).session(session);
    requireOpen(campaign);

    if (address !== undefined) pledge.address = readAddress(address);
    // A form may send the old date back. That is fine even when it has passed.
    if (
      preferredCollectionDate !== undefined &&
      preferredCollectionDate !== pledge.preferredCollectionDate.toISOString()
    ) {
      pledge.preferredCollectionDate = readCollectionDate(
        preferredCollectionDate,
      );
    }
    if (items !== undefined) {
      pledge.items = await reserve(
        campaign,
        readItems(items),
        session,
        pledge._id,
      );
    }
    return pledge.save({ session });
  });

  live.campaignChanged(updated.campaign);
  return updated;
};

/**
 * How many pledges are waiting to be collected, for each of these campaigns.
 * Returns a Map: campaign id → number. Campaigns without any are left out.
 */
exports.countOpen = async (campaignIds) => {
  const rows = await GoodsDonation.aggregate([
    { $match: { campaign: { $in: campaignIds }, status: 'pledged' } },
    { $group: { _id: '$campaign', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map(({ _id, count }) => [_id.toString(), count]));
};

/** Move an open pledge to its final state. Only one request can do this. */
const finish = async (id, status, session = null) => {
  const pledge = await GoodsDonation.findOneAndUpdate(
    { _id: id, status: 'pledged' },
    { status },
    { session, returnDocument: 'after' },
  );
  if (!pledge) requirePledged(await findPledge(id, session), status);
  return pledge;
};

exports.cancel = async (id, donorId) => {
  requireDonor(await findPledge(id), donorId, 'cancel');
  const pledge = await finish(id, 'cancelled');
  live.campaignChanged(pledge.campaign);
  await notifications.pledgeCancelled(pledge);
  return pledge;
};

/** The creator picked the items up, so they count as received. */
exports.collect = async (id, creatorId) => {
  const { campaign: campaignId } = await findPledge(id);
  const campaign = await Campaign.findOne({
    _id: campaignId,
    isDeleted: false,
  });
  if (!campaign) throw new AppError('Campaign not found.', 404);
  if (!campaign.creator.equals(creatorId)) {
    throw new AppError(
      'Only campaign creator can mark this donation collected.',
      403,
    );
  }

  const result = await mongoose.connection.transaction(async (session) => {
    // Claim the pledge first. Its items are the ones saved at this moment,
    // even if the donor was editing them.
    const pledge = await finish(id, 'collected', session);
    for (const { item, quantity } of pledge.items) {
      const wanted = findCampaignItem(campaign, item);
      if (!wanted) continue;
      await Campaign.updateOne(
        { _id: campaign._id, 'items.name': wanted.name },
        { $inc: { 'items.$.received': quantity } },
        { session, timestamps: false },
      );
    }
    return { pledge, closed: await closeIfComplete(campaign._id, session) };
  });

  live.campaignChanged(campaign._id);
  await notifications.pledgeCollected(result.pledge, campaign);
  if (result.closed) await notifications.goalReached(result.closed);
  return result.pledge;
};
