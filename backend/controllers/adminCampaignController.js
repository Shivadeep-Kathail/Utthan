const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const AppError = require('../utils/appError');
const ApiFeatures = require('../utils/apiFeatures');
const lifecycle = require('../services/campaignLifecycle');

const LIST_OPTIONS = {
  filter: ['type', 'category', 'status'],
  range: ['amountNeeded', 'createdAt'],
  sort: ['createdAt', 'updatedAt', 'title', 'status', 'type', 'category'],
  fields: [
    'title',
    'slug',
    'creator',
    'description',
    'type',
    'category',
    'status',
    'amountNeeded',
    'amountRaised',
    'participantGoal',
    'participantCount',
    'items',
    'coverImage',
    'images',
    'location',
    'isDeleted',
    'deletedAt',
    'createdAt',
    'updatedAt',
  ],
};

// Campaign Listing
const getCampaignsByQuery = (query) => async (req, res) => {
  const { rows, paging } = await new ApiFeatures(
    Campaign.find(query).populate('creator', 'name email isDeleted').lean(),
    req.query,
    LIST_OPTIONS,
  ).run();

  res.status(200).json({
    status: 'success',
    ...paging,
    data: {
      campaigns: rows,
    },
  });
};

const getByStatus = (status) =>
  getCampaignsByQuery({ status, isDeleted: false });

exports.getAllCampaigns = getCampaignsByQuery({});
exports.getAllDeletedCampaigns = getCampaignsByQuery({ isDeleted: true });
exports.getAllPendingCampaigns = getByStatus('pending');
exports.getAllActiveCampaigns = getByStatus('active');
exports.getAllFlaggedCampaigns = getByStatus('flagged');
exports.getAllRejectedCampaigns = getByStatus('rejected');
exports.getAllClosedCampaigns = getByStatus('closed');

// Number of campaigns behind each admin tab, in one request
exports.getCampaignCounts = async (req, res) => {
  const groups = await Campaign.aggregate([
    {
      $group: {
        _id: { $cond: ['$isDeleted', 'deleted', '$status'] },
        count: { $sum: 1 },
      },
    },
  ]);

  const counts = {
    pending: 0,
    active: 0,
    flagged: 0,
    rejected: 0,
    closed: 0,
    deleted: 0,
    all: 0,
  };
  groups.forEach(({ _id, count }) => {
    counts[_id] = count;
    counts.all += count;
  });

  res.status(200).json({
    status: 'success',
    data: {
      counts,
    },
  });
};

exports.getCampaign = async (req, res, next) => {
  const campaign = await Campaign.findById(req.params.id)
    .select('+moderationHistory')
    .populate('creator', 'name email isDeleted')
    .populate('moderationHistory.by', 'name');
  if (!campaign) {
    return next(new AppError('No campaign found!', 404));
  }
  res.status(200).json({
    status: 'success',
    data: {
      campaign,
    },
  });
};

// Campaign Management
const sendCampaign = (res, campaign) =>
  res.status(200).json({
    status: 'success',
    data: {
      campaign,
    },
  });

const moderate = (action) => async (req, res) => {
  const campaign = await lifecycle.moderate(
    action,
    req.params.id,
    req.user.id,
    req.body,
  );
  sendCampaign(res, campaign);
};

exports.approveCampaign = moderate('approve');
exports.rejectCampaign = moderate('reject');
exports.flagCampaign = moderate('flag');
exports.reinstateCampaign = moderate('reinstate');
exports.closeCampaign = moderate('close');

exports.softDeleteCampaign = async (req, res) => {
  sendCampaign(res, await lifecycle.softDelete(req.params.id, req.user.id));
};

exports.restoreCampaign = async (req, res) => {
  sendCampaign(res, await lifecycle.restore(req.params.id, req.user.id));
};

// Permanently Delete Campaign (admins only, see the route)
exports.permanentlyDeleteCampaign = async (req, res, next) => {
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) {
    return next(new AppError('No campaign found!', 404));
  }
  if (!campaign.isDeleted) {
    return next(
      new AppError('Only deleted campaigns can be permanently deleted.', 409),
    );
  }

  const receivedMoney = await Donation.exists({
    campaign: campaign._id,
    status: { $in: ['captured', 'refunded'] },
  });
  if (receivedMoney) {
    return next(
      new AppError(
        'This campaign has received donations, so its record must be kept.',
        409,
      ),
    );
  }

  // Still deleted? It may have been restored since it was loaded.
  const { deletedCount } = await Campaign.deleteOne({
    _id: campaign._id,
    isDeleted: true,
  });
  if (deletedCount === 0) {
    return next(
      new AppError('Only deleted campaigns can be permanently deleted.', 409),
    );
  }

  res.status(204).end();
};
