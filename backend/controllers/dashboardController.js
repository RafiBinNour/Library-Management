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
    // Run one-time catalog seed check and 60s-throttled overdue sync in parallel
    await Promise.all([ensureStarterBooksSeeded(), syncOverdueTransactions()]);

    const [
      bookAgg,
      memberAgg,
      loanAgg,
      totalCategories,
      totalAuthors,
      recentLoans,
      recentActivity,
    ] = await Promise.all([
      Book.aggregate([
        {
          $group: {
            _id: null,
            totalBooks: { $sum: 1 },
            totalCopies: { $sum: '$totalCopies' },
            availableCopies: { $sum: '$availableCopies' },
            issuedCopies: { $sum: '$issuedCopies' },
          },
        },
      ]),
      Member.aggregate([
        {
          $group: {
            _id: null,
            totalMembers: { $sum: 1 },
            activeMembers: {
              $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
            },
          },
        },
      ]),
      BorrowTransaction.aggregate([
        { $match: { status: { $in: ['issued', 'overdue'] } } },
        {
          $group: {
            _id: null,
            booksOnLoan: { $sum: 1 },
            overdueBooks: {
              $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] },
            },
          },
        },
      ]),
      Category.countDocuments(),
      Author.countDocuments(),
      BorrowTransaction.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .populate('book', 'title coverImage')
        .populate('member', 'fullName memberId')
        .lean(),
      ActivityLog.find().sort({ createdAt: -1 }).limit(8).lean(),
    ]);

    const books = bookAgg[0] || {
      totalBooks: 0,
      totalCopies: 0,
      availableCopies: 0,
      issuedCopies: 0,
    };
    const members = memberAgg[0] || { totalMembers: 0, activeMembers: 0 };
    const loans = loanAgg[0] || { booksOnLoan: 0, overdueBooks: 0 };

    res.json({
      success: true,
      data: {
        totalBooks: books.totalBooks,
        totalCopies: books.totalCopies,
        availableBooks: books.availableCopies,
        issuedCopies: books.issuedCopies,
        totalMembers: members.totalMembers,
        activeMembers: members.activeMembers,
        booksOnLoan: loans.booksOnLoan,
        overdueBooks: loans.overdueBooks,
        totalCategories,
        totalAuthors,
        recentLoans,
        recentActivity,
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
      .limit(limit)
      .lean();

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
