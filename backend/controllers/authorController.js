'use strict';

const Author = require('../models/Author');
const Book = require('../models/Book');
const { AppError } = require('../middleware/errorHandler');
const { toPublicUploadPath, removeUploadedFile } = require('../middleware/upload');
const { escapeRegex } = require('../utils/helpers');
const { recordActivity } = require('../services/activityService');

async function listAuthors(req, res, next) {
  try {
    const search = String(req.query.search || '').trim();
    const filter = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: rx }, { country: rx }, { biography: rx }];
    }

    const [authors, bookCounts] = await Promise.all([
      Author.find(filter).sort({ fullName: 1 }).lean(),
      Book.aggregate([
        {
          $group: {
            _id: '$author',
            bookCount: { $sum: 1 },
            copyCount: { $sum: '$totalCopies' },
          },
        },
      ]),
    ]);

    const countMap = new Map(bookCounts.map((c) => [String(c._id), c]));
    const items = authors.map((a) => {
      const stats = countMap.get(String(a._id)) || { bookCount: 0, copyCount: 0 };
      return {
        ...a,
        bookCount: stats.bookCount,
        copyCount: stats.copyCount,
      };
    });

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

async function getAuthorById(req, res, next) {
  try {
    const author = await Author.findById(req.params.id).lean();
    if (!author) throw new AppError('Author not found.', 404);

    const books = await Book.find({ author: author._id })
      .populate('category', 'name group')
      .sort({ publicationYear: -1, title: 1 });

    res.json({
      success: true,
      data: {
        author: { ...author, bookCount: books.length },
        books,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createAuthor(req, res, next) {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const biography = String(req.body.biography || '').trim();
    const country = String(req.body.country || '').trim();

    if (!fullName) throw new AppError('Author full name is required.', 400);

    const profileImage = req.file ? toPublicUploadPath('avatars', req.file.filename) : '';
    const author = await Author.create({ fullName, biography, country, profileImage });

    await recordActivity({
      type: 'author_added',
      title: `Added author “${author.fullName}”`,
      description: country ? `Country: ${country}` : 'Registered in author directory',
      entityType: 'Author',
      entityId: author._id,
    });

    res.status(201).json({
      success: true,
      message: 'Author added successfully.',
      data: author,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('avatars', req.file.filename));
    next(err);
  }
}

async function updateAuthor(req, res, next) {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) throw new AppError('Author not found.', 404);

    if (req.body.fullName !== undefined) {
      const trimmed = String(req.body.fullName).trim();
      if (!trimmed) throw new AppError('Author full name cannot be empty.', 400);
      author.fullName = trimmed;
    }
    if (req.body.biography !== undefined) author.biography = String(req.body.biography).trim();
    if (req.body.country !== undefined) author.country = String(req.body.country).trim();

    if (req.file) {
      const oldImg = author.profileImage;
      author.profileImage = toPublicUploadPath('avatars', req.file.filename);
      if (oldImg) removeUploadedFile(oldImg);
    }

    await author.save();

    await recordActivity({
      type: 'author_updated',
      title: `Updated author “${author.fullName}”`,
      description: author.country ? `Country: ${author.country}` : 'Author details updated',
      entityType: 'Author',
      entityId: author._id,
    });

    res.json({
      success: true,
      message: 'Author updated successfully.',
      data: author,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('avatars', req.file.filename));
    next(err);
  }
}

async function deleteAuthor(req, res, next) {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) throw new AppError('Author not found.', 404);

    const bookCount = await Book.countDocuments({ author: author._id });
    if (bookCount > 0) {
      throw new AppError(
        `Cannot delete “${author.fullName}” because ${bookCount} book${bookCount === 1 ? ' is' : 's are'} linked to this author.`,
        400
      );
    }

    const oldImg = author.profileImage;
    await author.deleteOne();
    if (oldImg) removeUploadedFile(oldImg);

    await recordActivity({
      type: 'author_deleted',
      title: `Deleted author “${author.fullName}”`,
      description: 'Removed from author directory',
      entityType: 'Author',
      entityId: author._id,
    });

    res.json({
      success: true,
      message: 'Author deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listAuthors,
  getAuthorById,
  createAuthor,
  updateAuthor,
  deleteAuthor,
};
