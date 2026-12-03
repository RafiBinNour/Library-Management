'use strict';

const express = require('express');
const { body } = require('express-validator');
const transactionController = require('../controllers/transactionController');
const { requireApiAuth } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

router.use(requireApiAuth);

router.post(
  '/issue',
  [
    body('memberId').isMongoId().withMessage('Please select a valid member.'),
    body('dueDate').notEmpty().withMessage('Due date is required.'),
  ],
  handleValidation,
  transactionController.handleIssue
);

router.get('/issued', transactionController.listIssued);

router.post(
  '/return',
  [body('transactionId').notEmpty().withMessage('Transaction ID is required.')],
  handleValidation,
  transactionController.handleReturn
);

router.get('/overdue', transactionController.listOverdue);
router.get('/history', transactionController.listHistory);
router.get('/history/export', transactionController.exportHistoryCSV);

module.exports = router;
