'use strict';

const express = require('express');
const reportController = require('../controllers/reportController');
const { requireApiAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireApiAuth);

router.get('/overview', reportController.getOverview);
router.get('/categories', reportController.getCategoryReports);
router.get('/borrowing', reportController.getBorrowingTrends);
router.get('/popular-books', reportController.getPopularBooks);
router.get('/export/csv', reportController.exportBooksReportCSV);

module.exports = router;
