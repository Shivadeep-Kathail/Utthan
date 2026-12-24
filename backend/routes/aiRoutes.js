const express = require('express');
const aiController = require('../controllers/aiController');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/status', aiController.getStatus);

router.use(auth.protect);

router.post('/suggest-tags', aiController.suggestTags);

module.exports = router;
