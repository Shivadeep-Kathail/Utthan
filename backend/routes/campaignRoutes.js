const express = require('express');
const rateLimiter = require('express-rate-limit');
const campaignController = require('../controllers/campaignController');
const participationController = require('../controllers/participationController');
const documentController = require('../controllers/documentController');
const donationController = require('../controllers/donationController');
const auth = require('../middleware/auth');

const router = express.Router();

// Campaign Listing Routes
router
  .route('/')
  .post(auth.protect, campaignController.createCampaign)
  .get(campaignController.getAllCampaigns);

// These come before /:slug, which would take them for a campaign
// Asked with a POST, so that where somebody is comes in the body. An address
// ends up in logs and in the history of a browser
router.post('/nearby', campaignController.getNearbyCampaigns);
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
router.get('/:slug/pass', auth.protect, documentController.getEventPass);

// Donation Routes
router.get('/:slug/donations', auth.protect, donationController.viewDonations);

// Payout Details Route
router.get(
  '/:slug/payout-details',
  auth.protect,
  campaignController.getPayoutDetails,
);

// Contact Route
// For each person, so that nobody can collect the numbers of all organisers
const contactLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.CONTACT_RATE_LIMIT_MAX) || 30,
  keyGenerator: (req) => req.user.id,
  message: {
    status: 'fail',
    message:
      'You have opened many contact details. Please wait 15 minutes and try again.',
  },
});
router.get(
  '/:slug/contact',
  auth.protect,
  contactLimiter,
  campaignController.getContact,
);

// Campaign Management Routes
router.patch('/:slug/end', auth.protect, campaignController.endCampaign);
router
  .route('/:slug')
  .get(auth.optionalAuth, campaignController.getCampaign)
  .patch(auth.protect, campaignController.updateCampaign)
  .delete(auth.protect, campaignController.deleteCampaign);

module.exports = router;
