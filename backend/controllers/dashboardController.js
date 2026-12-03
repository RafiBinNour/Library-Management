'use strict';

const Book = require('../models/Book');
const Member = require('../models/Member');
const Category = require('../models/Category');
const Author = require('../models/Author');
const BorrowTransaction = require('../models/BorrowTransaction');
const ActivityLog = require('../models/ActivityLog');
const { syncOverdueTransactions } = require('../services/transactionService');
const { ensureStarterBooksSeeded } = require('../services/catalogSeedService');

async function getStats(_req, res, next) {
  try {
    await ensureStarterBooksSeeded();
    await syncOverdueTransactions();

    const [
      totalBooks,
      bookCopyAgg,
      totalMembers,
      activeMembers,
      booksOnLoan,
      overdueBooks,
      totalCategories,
      totalAuthors,
      recentLoans,
    ] = await Promise.all([
      Book.countDocuments(),
      Book.aggregate([
        {
          $group: {
            _id: null,
            totalCopies: { $sum: '$totalCopies' },
            availableCopies: { $sum: '$availableCopies' },
            issuedCopies: { $sum: '$issuedCopies' },
          },
        },
      ]),
      Member.countDocuments(),
      Member.countDocuments({ status: 'active' }),
      BorrowTransaction.countDocuments({ status: { $in: ['issued', 'overdue'] } }),
      BorrowTransaction.countDocuments({ status: 'overdue' }),
      Category.countDocuments(),
      Author.countDocuments(),
      BorrowTransaction.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .populate('book', 'title coverImage')
        .populate('member', 'fullName memberId'),
    ]);

    const copies = bookCopyAgg[0] || {
      totalCopies: 0,
      availableCopies: 0,
      issuedCopies: 0,
    };

    res.json({
      success: true,
      data: {
        totalBooks,
        totalCopies: copies.totalCopies,
        availableBooks: copies.availableCopies,
        issuedCopies: copies.issuedCopies,
        totalMembers,
        activeMembers,
        booksOnLoan,
        overdueBooks,
        totalCategories,
        totalAuthors,
        recentLoans,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getRecentActivity(req, res, next) {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const type = req.query.type ? String(req.query.type) : '';
    const filter = type ? { type } : {};

    const activities = await ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit);

    res.json({
      success: true,
      data: activities,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStats,
  getRecentActivity,
};
