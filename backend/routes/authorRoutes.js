'use strict';

const express = require('express');
const authorController = require('../controllers/authorController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');

const router = express.Router();

router.use(requireApiAuth);

router.get('/', authorController.listAuthors);
router.get('/:id', authorController.getAuthorById);
router.post('/', uploadAvatar.single('profileImage'), authorController.createAuthor);
router.put('/:id', uploadAvatar.single('profileImage'), authorController.updateAuthor);
router.delete('/:id', authorController.deleteAuthor);

module.exports = router;
