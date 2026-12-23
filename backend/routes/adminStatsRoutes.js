const express = require('express');
const statsController = require('../controllers/statsController');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth.protect, auth.requireRole('admin', 'moderator'));

router.get('/', statsController.getAdminStats);

module.exports = router;
