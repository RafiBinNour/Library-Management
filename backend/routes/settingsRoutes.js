'use strict';

const express = require('express');
const settingsController = require('../controllers/settingsController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadLogo } = require('../middleware/upload');

const router = express.Router();

// Public non-sensitive branding (library name & tagline) for the login screen
router.get('/public', settingsController.getPublicBranding);

router.use(requireApiAuth);

router.get('/', settingsController.getSettings);
router.put('/', uploadLogo.single('libraryLogo'), settingsController.updateSettings);

module.exports = router;
