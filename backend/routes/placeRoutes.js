const express = require('express');
const rateLimiter = require('express-rate-limit');
const placeController = require('../controllers/placeController');

const router = express.Router();

// All visitors share one search a second, so nobody should use it up alone
const searchLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.ADDRESS_RATE_LIMIT_MAX) || 30,
  message: {
    status: 'fail',
    message:
      'You have searched for many places. Please wait 15 minutes and try again.',
  },
});

router.post('/search', searchLimiter, placeController.searchPlaces);

module.exports = router;
