'use strict';

const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { requireApiAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireApiAuth);

router.get('/stats', dashboardController.getStats);
router.get('/recent-activity', dashboardController.getRecentActivity);

module.exports = router;
