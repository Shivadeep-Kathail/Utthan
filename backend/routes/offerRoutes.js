const express = require('express');
const rateLimiter = require('express-rate-limit');
const offerController = require('../controllers/offerController');
const auth = require('../middleware/auth');

const router = express.Router();

// Everyone can try this. A login is only needed to pledge
router.use(auth.optionalAuth);

// People with a login have a daily limit of their own. All others share one,
// see services/aiLimit.js, and nobody should be able to use it up alone
const visitorLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AI_RATE_LIMIT_MAX) || 5,
  skip: (req) => Boolean(req.user),
  skipFailedRequests: true,
  message: {
    status: 'fail',
    message:
      'You have asked a few times in a row. Log in to go on, or choose from the list.',
  },
});

router.post('/read', visitorLimiter, offerController.readOffer);
router.post('/matches', offerController.findMatches);

module.exports = router;
