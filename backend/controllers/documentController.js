/**
 * What somebody can print: an acknowledgement for what they gave, and the pass
 * for an event they joined. Each answer only has what is on the paper.
 *
 * They are only for the person they belong to. Everyone else gets the same
 * answer as for one that doesn't exist, also creators and admins.
 */
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const { canParticipantSee } = require('../services/campaignAccess');
const AppError = require('../utils/appError');

/** Somebody else may use the same browser later, and a pass can change. */
const send = (res, data) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ status: 'success', data });
};

/** What this person gave, or a 404. The campaign is null when it was erased. */
const findOwn = async (Model, { params, user }) => {
  const own =
    mongoose.isObjectIdOrHexString(params.id) &&
    (await Model.findOne({ _id: params.id, donor: user.id }).populate(
      'campaign',
      'title',
    ));
  if (!own) throw new AppError('Donation not found.', 404);
  return own;
};

exports.getDonationReceipt = async (req, res) => {
  const donation = await findOwn(Donation, req);
  if (donation.status === 'refunded') {
    throw new AppError(
      'This donation was refunded, so there is no acknowledgement for it.',
      409,
    );
  }
  if (donation.status !== 'captured') {
    throw new AppError(
      'This payment is not confirmed, so there is no acknowledgement for it.',
      409,
    );
  }

  send(res, {
    receipt: {
      donor: req.user.name,
      campaign: donation.campaign?.title ?? null,
      amount: donation.amount,
      paidAt: donation.paidAt,
      razorpayPaymentId: donation.razorpayPaymentId,
      // Unknown for older ones, and those were all tests
      isTest: donation.isTest !== false,
    },
  });
};

const NOT_COLLECTED = {
  pledged:
    'These goods are not collected yet. The acknowledgement is there as soon as the organiser has marked them as collected.',
  released: 'This pledge was released, so there is no acknowledgement for it.',
  cancelled:
    'This pledge was cancelled, so there is no acknowledgement for it.',
};

exports.getGoodsReceipt = async (req, res) => {
  const pledge = await findOwn(GoodsDonation, req);
  if (pledge.status !== 'collected') {
    throw new AppError(NOT_COLLECTED[pledge.status], 409);
  }

  send(res, {
    receipt: {
      donor: req.user.name,
      campaign: pledge.campaign?.title ?? null,
      items: pledge.items.map(({ item, quantity, unit }) => ({
        item,
        quantity,
        unit,
      })),
      pledgedAt: pledge.createdAt,
      // Unknown for older ones. The website then leaves it out
      collectedAt: pledge.collectedAt,
    },
  });
};

/** Why nobody has a pass for this campaign at the moment, or nothing. */
const findPassProblem = (campaign) => {
  if (campaign.isDeleted) {
    return 'This campaign was removed, so there is no event pass.';
  }
  if (campaign.status === 'closed') {
    return 'This campaign is closed, so there is no event pass any more.';
  }
  if (!canParticipantSee(campaign)) {
    return 'This campaign is hidden at the moment, so there is no event pass.';
  }
  if (!campaign.eventStart || !campaign.eventEnd) {
    return 'The organiser has not added a date yet, so there is no event pass.';
  }
  return null;
};

exports.getEventPass = async (req, res) => {
  // Also a deleted one: whoever joined it still has it on their dashboard
  const campaign = await Campaign.findOne({ slug: req.params.slug }).select(
    '+moderationHistory',
  );
  const participation =
    campaign &&
    (await Participation.findOne({
      campaign: campaign._id,
      participant: req.user.id,
    }));
  if (!participation) throw new AppError('Event pass not found.', 404);

  const problem = findPassProblem(campaign);
  if (problem) throw new AppError(problem, 409);

  send(res, {
    pass: {
      // The website writes the end of it as the reference, here and in the
      // organiser's list
      participation: participation._id,
      name: req.user.name,
      campaign: campaign.title,
      eventStart: campaign.eventStart,
      eventEnd: campaign.eventEnd,
      address: campaign.location?.address,
      // The clock of a device can be wrong
      createdAt: new Date(),
    },
  });
};
