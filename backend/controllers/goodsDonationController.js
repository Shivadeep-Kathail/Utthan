const GoodsDonation = require('../models/GoodsDonationModel');
const { findVisible } = require('../services/campaignAccess');
const AppError = require('../utils/appError');
const withCampaign = require('../utils/withCampaign');
const goodsPledges = require('../services/goodsPledges');

exports.createGoodsDonation = async (req, res, next) => {
  const donation = await goodsPledges.create(
    req.params.slug,
    req.user,
    req.body,
  );

  res.status(201).json({
    status: 'success',
    data: {
      donation,
    },
  });
};

exports.getMyGoodsDonations = async (req, res, next) => {
  const donations = await GoodsDonation.find({
    donor: req.user.id,
  })
    .populate('campaign', withCampaign.FIELDS)
    .sort('-createdAt');

  res.status(200).json({
    status: 'success',
    results: donations.length,
    data: {
      donations: donations.map(withCampaign),
    },
  });
};

exports.getGoodsDonation = async (req, res, next) => {
  const donation = await GoodsDonation.findById(req.params.id).populate({
    path: 'campaign',
    select: 'title slug creator status',
    populate: {
      path: 'creator',
      select: 'name',
    },
  });

  if (!donation) {
    return next(new AppError('Donation not found.', 404));
  }

  const isDonor = donation.donor.equals(req.user.id);
  // The campaign is missing when it was erased from the database
  const isCreator = donation.campaign?.creator?._id.equals(req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (!isDonor && !isCreator && !isAdmin) {
    return next(
      new AppError('You are not authorized to view this donation.', 403),
    );
  }

  res.status(200).json({
    status: 'success',
    data: {
      donation,
    },
  });
};

exports.viewCampaignGoodsDonations = async (req, res, next) => {
  const campaign = await findVisible(req.params.slug, req.user);
  if (!campaign.creator.equals(req.user.id) && req.user.role !== 'admin') {
    return next(
      new AppError(
        'Only campaign creator or admin can view all donations of this campaign.',
        403,
      ),
    );
  }

  const donations = await GoodsDonation.find({
    campaign: campaign._id,
  })
    .select(
      'donor items address status preferredCollectionDate createdAt collectedAt',
    )
    .populate('donor', 'name')
    .sort('-createdAt -_id');

  res.status(200).json({
    status: 'success',
    results: donations.length,
    data: {
      donations,
    },
  });
};

exports.updateGoodsDonation = async (req, res, next) => {
  const donation = await goodsPledges.update(
    req.params.id,
    req.user.id,
    req.body,
  );

  res.status(200).json({
    status: 'success',
    data: {
      donation,
    },
  });
};

exports.cancelGoodsDonation = async (req, res, next) => {
  const donation = await goodsPledges.cancel(req.params.id, req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      donation,
    },
  });
};

exports.releaseGoodsDonation = async (req, res, next) => {
  const donation = await goodsPledges.release(req.params.id, req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      donation,
    },
  });
};

exports.markGoodsDonationCollected = async (req, res, next) => {
  const donation = await goodsPledges.collect(req.params.id, req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      donation,
    },
  });
};
