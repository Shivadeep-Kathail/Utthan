const Donation = require('../models/donationModel');
const Campaign = require('../models/campaignModel');
const ApiFeatures = require('../utils/apiFeatures');
const AppError = require('../utils/appError');
const filterObject = require('../utils/filterObj');
const withCampaign = require('../utils/withCampaign');

// What the creator of a campaign learns about a donation, here and in the list
// of all its donations: who gave how much, but no email or payment numbers
const CREATOR_FIELDS = [
  '_id',
  'donor',
  'campaign',
  'amount',
  'currency',
  'status',
  'paidAt',
  'createdAt',
];

const toCreatorView = (donation) => {
  const result = filterObject(donation.toObject(), ...CREATOR_FIELDS);
  if (result.donor) result.donor = filterObject(result.donor, '_id', 'name');
  return result;
};

exports.getMyDonations = async (req, res, next) => {
  const donations = await Donation.find({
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

exports.getAllDonations = async (req, res) => {
  const { rows, paging } = await new ApiFeatures(
    Donation.find().populate('donor', 'name email').populate({
      path: 'campaign',
      select: 'title status isDeleted',
    }),
    req.query,
    {
      filter: ['status', 'campaign', 'donor'],
      range: ['amount', 'createdAt', 'paidAt'],
      sort: ['createdAt', 'amount', 'paidAt', 'status'],
      fields: [
        'donor',
        'campaign',
        'amount',
        'currency',
        'status',
        'paidAt',
        'razorpayOrderId',
        'razorpayPaymentId',
        'receipt',
        'paymentMethod',
        'isAnonymous',
        'failureReason',
        'createdAt',
        'updatedAt',
      ],
    },
  ).run();

  res.status(200).json({
    status: 'success',
    ...paging,
    data: {
      donations: rows,
    },
  });
};

exports.getSingleDonation = async (req, res, next) => {
  const donation = await Donation.findById(req.params.id)
    .populate({
      path: 'campaign',
      select: 'title slug creator status',
      populate: {
        path: 'creator',
        select: 'name',
      },
    })
    .populate('donor', 'name email');
  if (!donation) {
    return next(new AppError('Donation not found', 404));
  }

  // The donor or campaign is missing when it was erased from the database
  const isDonor = donation.donor?._id.equals(req.user.id);
  const isCreator = donation.campaign?.creator?._id.equals(req.user.id);
  const isAdmin = req.user.role === 'admin';
  if (!isDonor && !isCreator && !isAdmin) {
    return next(
      new AppError('You have no permission to view this donation', 403),
    );
  }

  res.status(200).json({
    status: 'success',
    data: {
      donation: isDonor || isAdmin ? donation : toCreatorView(donation),
    },
  });
};

exports.viewDonations = async (req, res, next) => {
  const campaign = await Campaign.findOne({
    slug: req.params.slug,
    isDeleted: false,
  });
  if (!campaign) {
    return next(new AppError('Campaign not found.', 404));
  }
  if (!campaign.creator.equals(req.user.id) && req.user.role !== 'admin') {
    return next(
      new AppError(
        'Only campaign creator or admin can view all donations of this campaign.',
        403,
      ),
    );
  }

  const donations = await Donation.find({
    campaign: campaign._id,
  })
    .select('amount status paidAt createdAt')
    .populate('donor', 'name');

  res.status(200).json({
    status: 'success',
    results: donations.length,
    data: {
      donations,
    },
  });
};
