const express = require('express');
const documentController = require('../controllers/documentController');
const donationController = require('../controllers/donationController');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth.protect);

router.get('/me', donationController.getMyDonations);

// Not for moderators, who can't open a single donation of others either
router.get(
  '/admin',
  auth.requireRole('admin'),
  donationController.getAllDonations,
);
router.get('/:id', donationController.getSingleDonation);
router.get('/:id/receipt', documentController.getDonationReceipt);

module.exports = router;
