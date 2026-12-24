const express = require('express');
const campaignController = require('../controllers/campaignController');
const participationController = require('../controllers/participationController');
const donationController = require('../controllers/donationController');
const auth = require('../middleware/auth');

const router = express.Router();

// Campaign Listing Routes
router
  .route('/')
  .post(auth.protect, campaignController.createCampaign)
  .get(campaignController.getAllCampaigns);

// These come before /:slug, which would take them for a campaign
router.get('/nearby', campaignController.getNearbyCampaigns);
router.get('/tags', campaignController.getTags);
router.get('/my-campaigns', auth.protect, campaignController.getMyCampaigns);
router.get(
  '/my-participations',
  auth.protect,
  participationController.getMyParticipations,
);

// Participation Routes
router.post('/:slug/join', auth.protect, participationController.joinCampaign);
router.delete(
  '/:slug/leave',
  auth.protect,
  participationController.leaveCampaign,
);
router.get(
  '/:slug/participants',
  auth.protect,
  participationController.viewParticipants,
);
router.get(
  '/:slug/participation',
  auth.protect,
  participationController.checkParticipation,
);

// Donation Routes
router.get('/:slug/donations', auth.protect, donationController.viewDonations);

// Payout Details Route
router.get(
  '/:slug/payout-details',
  auth.protect,
  campaignController.getPayoutDetails,
);

// Campaign Management Routes
router.patch('/:slug/end', auth.protect, campaignController.endCampaign);
router
  .route('/:slug')
  .get(auth.optionalAuth, campaignController.getCampaign)
  .patch(auth.protect, campaignController.updateCampaign)
  .delete(auth.protect, campaignController.deleteCampaign);

module.exports = router;
