'use strict';

const Book = require('../models/Book');
const Author = require('../models/Author');
const Category = require('../models/Category');
const BorrowTransaction = require('../models/BorrowTransaction');
const LibrarySettings = require('../models/LibrarySettings');
const { AppError } = require('../middleware/errorHandler');
const { toPublicUploadPath, removeUploadedFile } = require('../middleware/upload');
const { normalizeISBN, isValidISBN, escapeRegex, parsePagination } = require('../utils/helpers');
const { recordActivity } = require('../services/activityService');
const { ensureStarterBooksSeeded, seedStarterBooks } = require('../services/catalogSeedService');

async function listBooks(req, res, next) {
  try {
    await ensureStarterBooksSeeded();
    const { page, limit, skip } = parsePagination(req.query, 12, 100);
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const author = String(req.query.author || '').trim();
    const availability = String(req.query.availability || 'all').trim();
    const sortBy = String(req.query.sort || 'dateAdded_desc').trim();

    const filter = {};
    if (category && category !== 'all') filter.category = category;
    if (author && author !== 'all') filter.author = author;
    const andClauses = [];
    if (availability === 'available') {
      filter.availableCopies = { $gt: 0 };
      filter.availabilityPolicy = { $ne: 'reference-only' };
    }
    if (availability === 'unavailable') {
      andClauses.push({ $or: [{ availableCopies: 0 }, { availabilityPolicy: 'reference-only' }] });
    }
    if (availability === 'reference-only') {
      filter.availabilityPolicy = 'reference-only';
    }

    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      const [matchingAuthors, matchingCategories] = await Promise.all([
        Author.find({ fullName: rx }).select('_id'),
        Category.find({ name: rx }).select('_id'),
      ]);
      andClauses.push({
        $or: [
          { title: rx },
          { isbn: rx },
          { publisher: rx },
          { shelfNumber: rx },
          { language: rx },
          ...(matchingAuthors.length ? [{ author: { $in: matchingAuthors.map((a) => a._id) } }] : []),
          ...(matchingCategories.length ? [{ category: { $in: matchingCategories.map((c) => c._id) } }] : []),
        ],
      });
    }

    if (andClauses.length === 1) {
      Object.assign(filter, andClauses[0]);
    } else if (andClauses.length > 1) {
      filter.$and = andClauses;
    }

    const sortMap = {
      title_asc: { title: 1 },
      title_desc: { title: -1 },
      year_desc: { publicationYear: -1, title: 1 },
      year_asc: { publicationYear: 1, title: 1 },
      dateAdded_desc: { dateAdded: -1, createdAt: -1 },
      dateAdded_asc: { dateAdded: 1, createdAt: 1 },
    };
    const sort = sortMap[sortBy] || sortMap.dateAdded_desc;

    const [items, total, summaryAgg] = await Promise.all([
      Book.find(filter)
        .populate('author', 'fullName country')
        .populate('category', 'name group icon isPriorityTech')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      Book.countDocuments(filter),
      Book.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalCopies: { $sum: '$totalCopies' },
            availableCopies: { $sum: '$availableCopies' },
            issuedCopies: { $sum: '$issuedCopies' },
          },
        },
      ]),
    ]);

    const summary = summaryAgg[0] || { totalCopies: 0, availableCopies: 0, issuedCopies: 0 };

    res.json({
      success: true,
      data: {
        items,
        summary: {
          totalTitles: total,
          totalCopies: summary.totalCopies,
          availableCopies: summary.availableCopies,
          issuedCopies: summary.issuedCopies,
        },
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getBookById(req, res, next) {
  try {
    const book = await Book.findById(req.params.id)
      .populate('author', 'fullName biography country profileImage')
      .populate('category', 'name group description icon isPriorityTech');

    if (!book) throw new AppError('Book not found.', 404);

    const [transactions, totalBorrows, activeBorrows, overdueBorrows] = await Promise.all([
      BorrowTransaction.find({ book: book._id })
        .populate('member', 'fullName memberId phone status')
        .sort({ createdAt: -1 })
        .limit(20),
      BorrowTransaction.countDocuments({ book: book._id }),
      BorrowTransaction.countDocuments({ book: book._id, status: { $in: ['issued', 'overdue'] } }),
      BorrowTransaction.countDocuments({ book: book._id, status: 'overdue' }),
    ]);

    res.json({
      success: true,
      data: {
        book,
        stats: {
          totalBorrows,
          activeBorrows,
          overdueBorrows,
        },
        recentTransactions: transactions,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createBook(req, res, next) {
  try {
    const title = String(req.body.title || '').trim();
    const isbn = normalizeISBN(req.body.isbn || '');
    const authorId = req.body.author;
    const categoryId = req.body.category;
    const totalCopies = parseInt(req.body.totalCopies, 10);
    const publicationYear = req.body.publicationYear ? parseInt(req.body.publicationYear, 10) : null;
    const price = req.body.price !== undefined && req.body.price !== '' ? Number(req.body.price) : 0;

    if (!title) throw new AppError('Book title is required.', 400);
    if (!isbn || !isValidISBN(isbn)) {
      throw new AppError('Valid ISBN-10 or ISBN-13 is required.', 400);
    }
    if (!Number.isInteger(totalCopies) || totalCopies < 0 || totalCopies > 10000) {
      throw new AppError('Total copies must be a whole number between 0 and 10,000.', 400);
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError('Price must be a non-negative number.', 400);
    }

    const [authorDoc, categoryDoc, settings] = await Promise.all([
      Author.findById(authorId),
      Category.findById(categoryId),
      LibrarySettings.getOrCreate(),
    ]);
    if (!authorDoc) throw new AppError('Selected author does not exist.', 400);
    if (!categoryDoc) throw new AppError('Selected category does not exist.', 400);

    const requestedPolicy = String(req.body.availabilityPolicy || '').trim();
    const availabilityPolicy = ['available', 'reference-only'].includes(requestedPolicy)
      ? requestedPolicy
      : settings.defaultBookAvailability || 'available';

    const coverImage = req.file ? toPublicUploadPath('book-covers', req.file.filename) : '';

    const book = await Book.create({
      title,
      isbn,
      author: authorDoc._id,
      category: categoryDoc._id,
      publisher: String(req.body.publisher || '').trim(),
      publicationYear: Number.isInteger(publicationYear) ? publicationYear : null,
      language: String(req.body.language || 'English').trim() || 'English',
      description: String(req.body.description || '').trim(),
      coverImage,
      shelfNumber: String(req.body.shelfNumber || '').trim(),
      totalCopies,
      availableCopies: totalCopies,
      issuedCopies: 0,
      price,
      availabilityPolicy,
      dateAdded: req.body.dateAdded ? new Date(req.body.dateAdded) : new Date(),
    });

    await book.populate([
      { path: 'author', select: 'fullName country' },
      { path: 'category', select: 'name group icon isPriorityTech' },
    ]);

    await recordActivity({
      type: 'book_added',
      title: `Added “${book.title}”`,
      description: `${totalCopies} cop${totalCopies === 1 ? 'y' : 'ies'} added under ${categoryDoc.name}`,
      entityType: 'Book',
      entityId: book._id,
      notify: {
        type: 'book',
        title: 'New book added',
        message: `“${book.title}” by ${authorDoc.fullName} added to ${categoryDoc.name}.`,
        link: `/book-details.html?id=${book._id}`,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Book added successfully.',
      data: book,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('book-covers', req.file.filename));
    next(err);
  }
}

async function updateBook(req, res, next) {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) throw new AppError('Book not found.', 404);

    const title = req.body.title !== undefined ? String(req.body.title).trim() : book.title;
    const isbn = req.body.isbn !== undefined ? normalizeISBN(req.body.isbn) : book.isbn;
    const totalCopies =
      req.body.totalCopies !== undefined ? parseInt(req.body.totalCopies, 10) : book.totalCopies;
    const publicationYear =
      req.body.publicationYear !== undefined
        ? req.body.publicationYear === ''
          ? null
          : parseInt(req.body.publicationYear, 10)
        : book.publicationYear;
    const price =
      req.body.price !== undefined && req.body.price !== '' ? Number(req.body.price) : book.price;

    if (!title) throw new AppError('Book title is required.', 400);
    if (!isbn || !isValidISBN(isbn)) {
      throw new AppError('Valid ISBN-10 or ISBN-13 is required.', 400);
    }
    if (!Number.isInteger(totalCopies) || totalCopies < 0 || totalCopies > 10000) {
      throw new AppError('Total copies must be a whole number between 0 and 10,000.', 400);
    }
    if (totalCopies < book.issuedCopies) {
      throw new AppError(
        `Total copies cannot be less than the ${book.issuedCopies} cop${book.issuedCopies === 1 ? 'y' : 'ies'} currently on loan.`,
        400
      );
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError('Price must be a non-negative number.', 400);
    }

    if (req.body.author) {
      const exists = await Author.exists({ _id: req.body.author });
      if (!exists) throw new AppError('Selected author does not exist.', 400);
      book.author = req.body.author;
    }

    if (req.body.category) {
      const exists = await Category.exists({ _id: req.body.category });
      if (!exists) throw new AppError('Selected category does not exist.', 400);
      book.category = req.body.category;
    }

    book.title = title;
    book.isbn = isbn;
    book.publisher = req.body.publisher !== undefined ? String(req.body.publisher).trim() : book.publisher;
    book.publicationYear = publicationYear;
    book.language = req.body.language !== undefined ? String(req.body.language).trim() || 'English' : book.language;
    book.description = req.body.description !== undefined ? String(req.body.description).trim() : book.description;
    book.shelfNumber = req.body.shelfNumber !== undefined ? String(req.body.shelfNumber).trim() : book.shelfNumber;
    book.price = price;
    book.totalCopies = totalCopies;
    book.availableCopies = totalCopies - book.issuedCopies;
    if (
      req.body.availabilityPolicy &&
      ['available', 'reference-only'].includes(req.body.availabilityPolicy)
    ) {
      book.availabilityPolicy = req.body.availabilityPolicy;
    }

    if (req.file) {
      const oldCover = book.coverImage;
      book.coverImage = toPublicUploadPath('book-covers', req.file.filename);
      if (oldCover) removeUploadedFile(oldCover);
    }

    await book.save();
    await book.populate([
      { path: 'author', select: 'fullName country' },
      { path: 'category', select: 'name group icon isPriorityTech' },
    ]);

    await recordActivity({
      type: 'book_updated',
      title: `Updated “${book.title}”`,
      description: `Inventory now ${book.availableCopies}/${book.totalCopies} available`,
      entityType: 'Book',
      entityId: book._id,
    });

    res.json({
      success: true,
      message: 'Book updated successfully.',
      data: book,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('book-covers', req.file.filename));
    next(err);
  }
}

async function deleteBook(req, res, next) {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) throw new AppError('Book not found.', 404);

    if (book.issuedCopies > 0) {
      throw new AppError('Cannot delete a book that currently has copies on loan.', 400);
    }

    const hasTransactions = await BorrowTransaction.exists({ book: book._id });
    if (hasTransactions) {
      throw new AppError(
        'This book has borrowing history records and cannot be deleted to preserve audit history.',
        400
      );
    }

    const cover = book.coverImage;
    await book.deleteOne();
    if (cover) removeUploadedFile(cover);

    await recordActivity({
      type: 'book_deleted',
      title: `Deleted “${book.title}”`,
      description: `ISBN ${book.isbn} removed from catalogue`,
      entityType: 'Book',
      entityId: book._id,
    });

    res.json({
      success: true,
      message: 'Book deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
}

async function seedStarterCatalog(_req, res, next) {
  try {
    const result = await seedStarterBooks();
    if (result.booksInserted > 0) {
      await recordActivity({
        type: 'book_added',
        title: `Imported ${result.booksInserted} starter books`,
        description: `Populated ${result.categoriesCount} categories with 10 books each`,
        entityType: 'Book',
      });
    }
    res.json({
      success: true,
      message:
        result.booksInserted > 0
          ? `Added ${result.booksInserted} books across ${result.categoriesCount} categories.`
          : `All ${result.totalCatalog} starter books across ${result.categoriesCount} categories are already present.`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listBooks,
  getBookById,
  createBook,
  updateBook,
  deleteBook,
  seedStarterCatalog,
};
