const express = require('express');
const documentController = require('../controllers/documentController');
const donationController = require('../controllers/donationController');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth.protect);

router.get('/me', donationController.getMyDonations);

router.get(
  '/admin',
  auth.requireRole('admin', 'moderator'),
  donationController.getAllDonations,
);
router.get('/:id', donationController.getSingleDonation);
router.get('/:id/receipt', documentController.getDonationReceipt);

module.exports = router;
