'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes before trying again.',
  },
});

router.post(
  '/login',
  loginLimiter,
  [
    body('identifier').optional().isString().trim(),
    body('password').isString().notEmpty().withMessage('Password is required.'),
  ],
  handleValidation,
  authController.login
);

router.post('/logout', authController.logout);
router.get('/me', requireApiAuth, authController.me);

router.put(
  '/profile',
  requireApiAuth,
  uploadAvatar.single('avatar'),
  authController.updateProfile
);

router.post(
  '/change-password',
  requireApiAuth,
  [
    body('currentPassword').isString().notEmpty().withMessage('Current password is required.'),
    body('newPassword')
      .isString()
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters long.'),
  ],
  handleValidation,
  authController.changePassword
);

module.exports = router;
