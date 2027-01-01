const { isDeepStrictEqual } = require('util');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const User = require('../models/userModel');
const AppError = require('../utils/appError');
const ApiFeatures = require('../utils/apiFeatures');
const contact = require('../utils/contact');
const event = require('../utils/eventTime');
const filterObject = require('../utils/filterObj');
const { canSee, findVisible, notFound } = require('../services/campaignAccess');
const lifecycle = require('../services/campaignLifecycle');
const notifications = require('../services/notifications');
const nearby = require('../services/nearbyCampaigns');
const { checkMove, describeLimit } = require('../services/campaignPlace');
const { listItems } = require('../services/campaignProgress');
const { countOpen } = require('../services/goodsPledges');
const { isPersonal, requireNotErased } = require('../services/personalData');
const { requireActive } = require('../services/promises');
const { DRIVE, asksFor, whereType } = require('../utils/needs');
const { readTags } = require('../utils/tags');

const { PUBLIC_STATUSES } = Campaign;

const LIST_OPTIONS = {
  // ?tags= finds the campaigns that have this tag among theirs
  filter: ['type', 'category', 'tags', 'status'],
  convert: { type: whereType },
  range: ['amountNeeded', 'amountRaised', 'participantGoal', 'createdAt'],
  sort: [
    'createdAt',
    'title',
    'amountNeeded',
    'amountRaised',
    'participantGoal',
    'participantCount',
  ],
  fields: [
    'title',
    'slug',
    'creator',
    'description',
    'type',
    'category',
    'tags',
    'status',
    'amountNeeded',
    'amountRaised',
    'participantGoal',
    'participantCount',
    ...event.FIELDS,
    'items',
    'coverImage',
    'images',
    'location',
    'createdAt',
    'updatedAt',
  ],
};

// Changing any of these on a live campaign sends it back for review
const REVIEWED_FIELDS = [
  'title',
  'description',
  'category',
  'tags',
  'coverImage',
  'images',
];
const EDITABLE_FIELDS = [
  ...REVIEWED_FIELDS,
  'location',
  'payoutDetails',
  ...contact.FIELDS,
  ...event.FIELDS,
];

// The goal each campaign type needs, and what belongs to it. Those of other
// types are dropped.
const TYPE_FIELDS = {
  fundraising: ['amountNeeded', 'payoutDetails'],
  participation: ['participantGoal', ...event.FIELDS],
  'goods-donation': ['items'],
  [DRIVE]: [
    'amountNeeded',
    'payoutDetails',
    'participantGoal',
    ...event.FIELDS,
    'items',
  ],
};

// Internal fields that must never be in a response to a creator or visitor
const PRIVATE_FIELDS = [
  'payoutDetails',
  ...contact.FIELDS,
  'moderationHistory',
  'originalLocation',
  'isDeleted',
  'deletedAt',
  'deletedBy',
];

const toPublicCampaign = (campaign) => {
  const result = campaign.toObject();
  PRIVATE_FIELDS.forEach((field) => delete result[field]);
  return result;
};

const toCreatorCampaign = (campaign) => ({
  ...toPublicCampaign(campaign),
  moderationReason: lifecycle.currentReason(campaign),
});

/**
 * Two campaigns with the same title, created at the same moment, choose the
 * same address. The database refuses the second one, which then chooses again.
 */
const createWithFreeSlug = async (fields, attempts = 10) => {
  try {
    const [created] = await mongoose.connection.transaction(async (session) => {
      await requireActive(fields.creator, session);
      return Campaign.create([fields], { session });
    });
    return created;
  } catch (err) {
    if (!err.keyPattern?.slug || attempts === 1) throw err;
    return createWithFreeSlug(fields, attempts - 1);
  }
};

const isMissing = (value) => value == null || value === '';

/**
 * The dates in a request are text. They have to be read before anything else:
 * a text is never equal to the date that is saved, so every edit would look
 * like a change.
 */
const readEvent = (fields, saved) => {
  for (const field of event.FIELDS) {
    if (!Object.hasOwn(fields, field)) continue;
    if (!isMissing(fields[field])) {
      fields[field] = event.readMoment(fields[field]);
    } else if (saved?.[field]) {
      throw new AppError("The date of an event can't be removed.", 400);
    } else {
      delete fields[field];
    }
  }
};

exports.createCampaign = async (req, res, next) => {
  const type = req.body?.type ?? 'fundraising';
  if (typeof type !== 'string') {
    return next(new AppError('Invalid campaign type.', 400));
  }
  const data = filterObject(
    req.body,
    'title',
    'description',
    'category',
    'tags',
    'coverImage',
    'images',
    'location',
    ...contact.FIELDS,
    ...(Object.hasOwn(TYPE_FIELDS, type) ? TYPE_FIELDS[type] : []),
  );

  if (data.tags !== undefined) data.tags = readTags(data.tags);
  contact.readContact(data);
  // The model drops them when nobody is asked to come
  if (asksFor({ ...data, type }, 'people')) readEvent(data);
  else event.FIELDS.forEach((field) => delete data[field]);

  // A drive that doesn't collect goods can leave the items out
  if (type === DRIVE && (data.items == null || data.items.length === 0)) {
    delete data.items;
  }
  if (type === 'goods-donation' || data.items !== undefined) {
    if (!Array.isArray(data.items) || data.items.length === 0) {
      return next(new AppError('Please list at least one item.', 400));
    }
    // "received" is left out: it only changes when pledges are collected
    data.items = data.items.map((item) => ({
      name: item?.name,
      needed: item?.needed,
      unit: item?.unit,
    }));
  }

  const newCampaign = await createWithFreeSlug({
    ...data,
    type,
    creator: req.user.id,
  });

  res.status(201).json({
    status: 'success',
    data: {
      campaign: toPublicCampaign(newCampaign),
    },
  });
};

// To load them, because the model leaves them out
const WITH_CONTACT = contact.FIELDS.map((field) => `+${field}`).join(' ');

/**
 * The contact details that a campaign has, or null. Needs one that was loaded
 * with them. Nobody can be reached there once the account is closed.
 */
const findContact = async (campaign) => {
  const found = contact.FIELDS.filter((field) => campaign[field]);
  // The creator is missing when their account was erased
  if (found.length === 0 || !campaign.creator) return null;
  const isActive = await User.exists({
    _id: campaign.creator._id,
    ...User.ACTIVE,
  });
  if (!isActive) return null;
  return Object.fromEntries(found.map((field) => [field, campaign[field]]));
};

exports.getCampaign = async (req, res, next) => {
  const campaign = await Campaign.findOne({
    slug: req.params.slug,
    isDeleted: false,
  })
    .select(`+originalLocation ${WITH_CONTACT}`)
    .populate('creator', 'name');
  if (!campaign || !canSee(campaign, req.user)) return next(notFound());

  const result = toPublicCampaign(campaign);
  // Only whether there are any. What they are is only for getContact
  result.hasContact = Boolean(await findContact(campaign));
  const mayEdit =
    req.user?.role === 'admin' ||
    // The creator is missing when their account was erased
    (req.user && campaign.creator?._id.equals(req.user._id));
  if (mayEdit) Object.assign(result, describeLimit(campaign));
  if (asksFor(campaign, 'goods')) {
    result.items = await listItems(campaign);
  }

  res.status(200).json({
    status: 'success',
    data: {
      campaign: result,
    },
  });
};

exports.getMyCampaigns = async (req, res, next) => {
  const mine = { creator: req.user.id, isDeleted: false };
  const [campaigns, withPayoutDetails] = await Promise.all([
    Campaign.find(mine).select('+moderationHistory').sort('-createdAt'),
    // Only the ids are read, so bank details never leave the database here
    Campaign.distinct('_id', {
      ...mine,
      'payoutDetails.method': { $exists: true },
    }),
  ]);
  const hasPayoutDetails = new Set(withPayoutDetails.map(String));
  const openPledges = await countOpen(
    campaigns
      .filter((campaign) => asksFor(campaign, 'goods'))
      .map(({ _id }) => _id),
  );

  res.status(200).json({
    status: 'success',
    results: campaigns.length,
    data: {
      campaigns: campaigns.map((campaign) => ({
        ...toCreatorCampaign(campaign),
        ...(asksFor(campaign, 'money') && {
          hasPayoutDetails: hasPayoutDetails.has(campaign._id.toString()),
        }),
        ...(asksFor(campaign, 'goods') && {
          openPledges: openPledges.get(campaign._id.toString()) ?? 0,
        }),
      })),
    },
  });
};

exports.getAllCampaigns = async (req, res, next) => {
  const { rows, paging } = await new ApiFeatures(
    Campaign.find({
      isDeleted: false,
      status: { $in: PUBLIC_STATUSES },
    }).populate('creator', 'name'),
    req.query,
    LIST_OPTIONS,
  ).run();

  res.status(200).json({
    status: 'success',
    ...paging,
    data: {
      campaigns: rows.map(toPublicCampaign),
    },
  });
};

/** Active campaigns around { lng, lat }, within `radius` km. */
exports.getNearbyCampaigns = async (req, res) => {
  const body = req.body ?? {};
  const place = nearby.readPlace(body);
  const match = {};
  for (const field of ['type', 'category', 'tags']) {
    const value = body[field];
    if (typeof value !== 'string' || value === '') continue;
    Object.assign(
      match,
      field === 'type' ? whereType(value) : { [field]: value },
    );
  }

  const { results, total } = await nearby.find(
    place,
    LIST_OPTIONS.fields,
    match,
  );

  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'success',
    results: results.length,
    total,
    data: {
      campaigns: results.map(({ campaign, distance }) => ({
        ...toPublicCampaign(campaign),
        distance,
      })),
    },
  });
};

const MAX_LISTED_TAGS = 50;

/** The tags of all public campaigns, the most used first. */
exports.getTags = async (req, res) => {
  const tags = await Campaign.aggregate([
    { $match: { isDeleted: false, status: { $in: PUBLIC_STATUSES } } },
    { $unwind: '$tags' },
    { $group: { _id: '$tags', campaigns: { $sum: 1 } } },
    { $sort: { campaigns: -1, _id: 1 } },
    { $limit: MAX_LISTED_TAGS },
    { $project: { _id: 0, tag: '$_id', campaigns: 1 } },
  ]);

  res.status(200).json({
    status: 'success',
    results: tags.length,
    data: {
      tags,
    },
  });
};

const isUnchanged = (campaign, field, value) => {
  const current = campaign.toObject()[field];
  if (field === 'location') {
    return ['address', 'coordinates'].every((key) =>
      isDeepStrictEqual(current?.[key], value[key]),
    );
  }
  return isDeepStrictEqual(
    current,
    typeof value === 'string' ? value.trim() : value,
  );
};

// What is stored for each way to be paid
const PAYOUT_FIELDS = {
  upi: ['upiId'],
  bank: ['accountHolderName', 'accountNumber', 'ifsc'],
};

/**
 * The payout details are read separately. Loading them with the campaign would
 * check them again on every edit, and older ones may not pass.
 */
const isSamePayout = async (campaign, value) => {
  const saved = await Campaign.findById(campaign._id)
    .select('payoutDetails')
    .lean();
  const current = saved?.payoutDetails;
  // The way it would be stored, so without spaces around it
  const next = new Campaign({ payoutDetails: value }).payoutDetails;
  return (
    Object.hasOwn(PAYOUT_FIELDS, next?.method) &&
    ['method', ...PAYOUT_FIELDS[next.method]].every(
      (key) => next[key] === current?.[key],
    )
  );
};

exports.updateCampaign = async (req, res, next) => {
  const campaign = await findVisible(req.params.slug, req.user, {
    select: `+moderationHistory +originalLocation ${WITH_CONTACT}`,
  });

  const isCreator = campaign.creator.equals(req.user.id);
  if (!isCreator && req.user.role !== 'admin') {
    return next(new AppError('Permission to update campaign denied!', 403));
  }

  const filteredBody = filterObject(req.body, ...EDITABLE_FIELDS);
  // Only campaigns that raise money are paid out
  if (!asksFor(campaign, 'money')) {
    delete filteredBody.payoutDetails;
  }
  // And only those that ask for people have an event
  const isEvent = asksFor(campaign, 'people');
  if (!isEvent) event.FIELDS.forEach((field) => delete filteredBody[field]);
  if (Object.keys(filteredBody).length === 0) {
    return next(new AppError('No valid fields provided for update.', 422));
  }
  const isContactOnly = Object.keys(filteredBody).every((field) =>
    contact.FIELDS.includes(field),
  );
  for (const field of ['location', 'payoutDetails']) {
    const value = filteredBody[field];
    if (value !== undefined && (value === null || typeof value !== 'object')) {
      return next(new AppError(`Invalid ${field}.`, 400));
    }
  }

  if (filteredBody.tags !== undefined) {
    filteredBody.tags = readTags(filteredBody.tags);
  }
  contact.readContact(filteredBody);
  readEvent(filteredBody, campaign);

  // The edit form sends every field, so work out what really changed
  const { payoutDetails } = filteredBody;
  if (payoutDetails && (await isSamePayout(campaign, payoutDetails))) {
    delete filteredBody.payoutDetails;
  }
  const changed = Object.keys(filteredBody).filter(
    (field) => !isUnchanged(campaign, field, filteredBody[field]),
  );
  const { status } = campaign;
  const originalLocation = campaign.toObject().originalLocation ?? null;

  if (
    isCreator &&
    ['flagged', 'closed'].includes(status) &&
    changed.some(
      (field) => ![...contact.FIELDS, 'payoutDetails'].includes(field),
    )
  ) {
    const kinds = asksFor(campaign, 'money') ? 'payout and contact' : 'contact';
    return next(
      new AppError(
        `Only ${kinds} details can be changed on a ${status} campaign.`,
        409,
      ),
    );
  }

  const hasNewDate = event.FIELDS.some((field) => changed.includes(field));
  const dateBefore = {
    eventStart: campaign.eventStart ?? null,
    eventEnd: campaign.eventEnd ?? null,
  };
  // The date can pass before anybody has reviewed it, and then it needs another
  const isWaitingAlone =
    ['pending', 'rejected'].includes(status) && campaign.participantCount === 0;
  if (hasNewDate && event.hasStarted(campaign) && !isWaitingAlone) {
    return next(
      new AppError(
        "The event has started, so its date can't be changed any more.",
        409,
      ),
    );
  }

  const placeBefore = [...campaign.location.coordinates];
  const addressBefore = campaign.location.address;
  changed.forEach((field) => campaign.set(field, filteredBody[field]));
  const hasNewLocation = changed.includes('location');
  if (hasNewLocation) await checkMove(campaign, placeBefore, isCreator);

  let action = null;
  // Contact details are never reviewed, so they don't send it back either
  if (isCreator && status === 'rejected' && !isContactOnly) {
    action = 'resubmit';
    campaign.status = 'pending';
  } else if (changed.length > 0 && !(isCreator && status === 'pending')) {
    // What creators change before the review is simply part of what is reviewed
    action = 'edit';
    if (
      isCreator &&
      status === 'active' &&
      changed.some((field) => REVIEWED_FIELDS.includes(field))
    ) {
      campaign.status = 'pending';
    }
  }
  if (action) {
    campaign.moderationHistory.push({
      action,
      from: status,
      to: campaign.status,
      changed,
      by: req.user.id,
    });
  }

  // Save only if nobody moderated the campaign in the meantime. Otherwise an
  // edit could slip into a campaign that was approved a moment ago. An admin
  // may also have moved it, and then the distance was measured from the old
  // place. And of two new dates at the same moment, one could have the start and
  // the other the end.
  campaign.$where = {
    status,
    isDeleted: false,
    ...(hasNewLocation && { originalLocation }),
    ...(hasNewDate && dateBefore),
  };
  try {
    await mongoose.connection.transaction(async (session) => {
      // Also an admin may have opened the form before the creator left
      if (isPersonal(changed)) {
        await requireNotErased(campaign.creator, session);
      }
      await campaign.save({ session });
    });
  } catch (err) {
    if (err.name !== 'DocumentNotFoundError') throw err;
    return next(
      new AppError(
        'This campaign was just reviewed. Reload it and try again.',
        409,
      ),
    );
  }

  const { address, coordinates } = campaign.location;
  const hasMoved =
    address.trim() !== addressBefore?.trim() ||
    coordinates.some((value, i) => value !== placeBefore[i]);
  // Where it was is no news once it is over
  if (isEvent && (hasNewDate || (hasMoved && !event.hasEnded(campaign)))) {
    await notifications.eventChanged(campaign, {
      hasNewDate,
      isFirstDate: dateBefore.eventStart === null,
      hasMoved,
    });
  }

  res.status(200).json({
    status: 'success',
    data: {
      campaign: {
        ...toCreatorCampaign(campaign),
        ...describeLimit(campaign),
      },
    },
  });
};

/** The creator ends their own campaign. Moderators have a route of their own. */
exports.endCampaign = async (req, res, next) => {
  const campaign = await findVisible(req.params.slug, req.user);
  if (!campaign.creator.equals(req.user.id)) {
    return next(
      new AppError('Only the campaign creator can end this campaign.', 403),
    );
  }

  const ended = await lifecycle.end(campaign, req.user.id);
  res.status(200).json({
    status: 'success',
    data: {
      campaign: toPublicCampaign(ended),
    },
  });
};

exports.deleteCampaign = async (req, res, next) => {
  const campaign = await findVisible(req.params.slug, req.user);
  if (!campaign.creator.equals(req.user.id)) {
    return next(
      new AppError('Only the campaign creator can delete this campaign.', 403),
    );
  }

  await lifecycle.softDelete(campaign._id, req.user.id);

  res.status(204).end();
};

exports.getPayoutDetails = async (req, res, next) => {
  const campaign = await Campaign.findOne({
    slug: req.params.slug,
  }).select('+payoutDetails');

  // Admins can still review the details of a deleted campaign
  if (
    !campaign ||
    !canSee(campaign, req.user) ||
    (campaign.isDeleted && req.user.role !== 'admin')
  ) {
    return next(notFound());
  }

  // Only the campaign creator or an admin can view payout details
  if (
    campaign.creator.toString() !== req.user.id &&
    req.user.role !== 'admin'
  ) {
    return next(
      new AppError('You do not have permission to view payout details', 403),
    );
  }

  res.status(200).json({
    status: 'success',
    data: {
      payoutDetails: campaign.payoutDetails || null,
    },
  });
};

/**
 * How to reach the organiser, for everyone who is logged in and can see the
 * campaign. Only what there is: a phone number, an email, or both.
 */
exports.getContact = async (req, res, next) => {
  const campaign = await findVisible(req.params.slug, req.user, {
    select: WITH_CONTACT,
  });
  const found = await findContact(campaign);
  if (!found) {
    return next(
      new AppError("The organiser hasn't added contact details.", 404),
    );
  }

  // Somebody else may use the same browser later
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'success',
    data: found,
  });
};
