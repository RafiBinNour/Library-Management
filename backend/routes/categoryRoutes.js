'use strict';

const express = require('express');
const { body } = require('express-validator');
const categoryController = require('../controllers/categoryController');
const { requireApiAuth } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

router.use(requireApiAuth);

router.get('/', categoryController.listCategories);
router.post('/seed', categoryController.seedDefaultCategories);
router.get('/:id', categoryController.getCategoryById);

router.post(
  '/',
  [body('name').isString().trim().notEmpty().withMessage('Category name is required.')],
  handleValidation,
  categoryController.createCategory
);

router.put('/:id', categoryController.updateCategory);
router.delete('/:id', categoryController.deleteCategory);

module.exports = router;
