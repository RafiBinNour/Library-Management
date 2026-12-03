'use strict';

const express = require('express');
const bookController = require('../controllers/bookController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadBookCover } = require('../middleware/upload');

const router = express.Router();

router.use(requireApiAuth);

router.get('/', bookController.listBooks);
router.post('/seed-starter', bookController.seedStarterCatalog);
router.get('/:id', bookController.getBookById);
router.post('/', uploadBookCover.single('coverImage'), bookController.createBook);
router.put('/:id', uploadBookCover.single('coverImage'), bookController.updateBook);
router.delete('/:id', bookController.deleteBook);

module.exports = router;
