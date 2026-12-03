'use strict';

const express = require('express');
const settingsController = require('../controllers/settingsController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadLogo } = require('../middleware/upload');

const router = express.Router();

router.use(requireApiAuth);

router.get('/', settingsController.getSettings);
router.put('/', uploadLogo.single('libraryLogo'), settingsController.updateSettings);

module.exports = router;
