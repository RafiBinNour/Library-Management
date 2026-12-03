'use strict';

const Category = require('../models/Category');
const Book = require('../models/Book');
const { AppError } = require('../middleware/errorHandler');
const { escapeRegex } = require('../utils/helpers');
const { DEFAULT_CATEGORIES } = require('../utils/defaultCategories');
const { recordActivity } = require('../services/activityService');
const { ensureStarterBooksSeeded } = require('../services/catalogSeedService');

const GROUP_PRIORITY = {
  'Programming Languages': 1,
  'Software Development': 2,
  'Advanced Technology': 3,
  'Other Categories': 4,
};

async function listCategories(req, res, next) {
  try {
    await ensureStarterBooksSeeded();
    const search = String(req.query.search || '').trim();
    const group = String(req.query.group || 'all').trim();

    const filter = {};
    if (group && group !== 'all') filter.group = group;
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: rx }, { description: rx }, { group: rx }];
    }

    const [categories, bookCounts] = await Promise.all([
      Category.find(filter).lean(),
      Book.aggregate([
        {
          $group: {
            _id: '$category',
            bookCount: { $sum: 1 },
            copyCount: { $sum: '$totalCopies' },
          },
        },
      ]),
    ]);

    const countMap = new Map(bookCounts.map((c) => [String(c._id), c]));

    const enriched = categories
      .map((cat) => {
        const stats = countMap.get(String(cat._id)) || { bookCount: 0, copyCount: 0 };
        return {
          ...cat,
          bookCount: stats.bookCount,
          copyCount: stats.copyCount,
        };
      })
      .sort((a, b) => {
        const pDiff = (GROUP_PRIORITY[a.group] || 99) - (GROUP_PRIORITY[b.group] || 99);
        if (pDiff !== 0) return pDiff;
        return a.name.localeCompare(b.name);
      });

    res.json({
      success: true,
      data: {
        items: enriched,
        groups: Category.GROUPS,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getCategoryById(req, res, next) {
  try {
    const category = await Category.findById(req.params.id).lean();
    if (!category) throw new AppError('Category not found.', 404);

    const books = await Book.find({ category: category._id })
      .populate('author', 'fullName')
      .sort({ title: 1 });

    res.json({
      success: true,
      data: {
        category: { ...category, bookCount: books.length },
        books,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const group = Category.GROUPS.includes(req.body.group) ? req.body.group : 'Other Categories';
    const description = String(req.body.description || '').trim();
    const icon = String(req.body.icon || 'book-open').trim() || 'book-open';

    if (!name) throw new AppError('Category name is required.', 400);

    const category = await Category.create({ name, group, description, icon });

    await recordActivity({
      type: 'category_added',
      title: `Created category “${category.name}”`,
      description: `Added under ${category.group}`,
      entityType: 'Category',
      entityId: category._id,
    });

    res.status(201).json({
      success: true,
      message: 'Category created successfully.',
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) throw new AppError('Category not found.', 404);

    if (req.body.name !== undefined) {
      const trimmed = String(req.body.name).trim();
      if (!trimmed) throw new AppError('Category name cannot be empty.', 400);
      category.name = trimmed;
    }
    if (req.body.group && Category.GROUPS.includes(req.body.group)) {
      category.group = req.body.group;
    }
    if (req.body.description !== undefined) {
      category.description = String(req.body.description).trim();
    }
    if (req.body.icon !== undefined) {
      category.icon = String(req.body.icon).trim() || 'book-open';
    }

    await category.save();

    await recordActivity({
      type: 'category_updated',
      title: `Updated category “${category.name}”`,
      description: `Group: ${category.group}`,
      entityType: 'Category',
      entityId: category._id,
    });

    res.json({
      success: true,
      message: 'Category updated successfully.',
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) throw new AppError('Category not found.', 404);

    const assignedBooks = await Book.countDocuments({ category: category._id });
    if (assignedBooks > 0) {
      throw new AppError(
        `Cannot delete “${category.name}” because ${assignedBooks} book${assignedBooks === 1 ? ' is' : 's are'} still assigned to it. Reassign those books first.`,
        400
      );
    }

    await category.deleteOne();

    await recordActivity({
      type: 'category_deleted',
      title: `Deleted category “${category.name}”`,
      description: `Removed from ${category.group}`,
      entityType: 'Category',
      entityId: category._id,
    });

    res.json({
      success: true,
      message: 'Category deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
}

async function seedDefaultCategories(_req, res, next) {
  try {
    let inserted = 0;
    for (const item of DEFAULT_CATEGORIES) {
      const exists = await Category.exists({ name: item.name });
      if (!exists) {
        await Category.create(item);
        inserted += 1;
      }
    }

    res.json({
      success: true,
      message:
        inserted > 0
          ? `Added ${inserted} programming & library categories.`
          : 'All default categories are already present.',
      data: { inserted, totalDefault: DEFAULT_CATEGORIES.length },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
  seedDefaultCategories,
};
