'use strict';

const mongoose = require('mongoose');
const Book = require('../models/Book');
const Category = require('../models/Category');
const Member = require('../models/Member');
const BorrowTransaction = require('../models/BorrowTransaction');
const LibrarySettings = require('../models/LibrarySettings');
const { syncOverdueTransactions } = require('../services/transactionService');
const { toCSV } = require('../utils/helpers');

function buildDateFilter(query) {
  const { period = 'year', dateFrom, dateTo } = query;
  const now = new Date();
  let start = null;
  let end = null;

  if (dateFrom || dateTo) {
    if (dateFrom) {
      const f = new Date(dateFrom);
      if (!Number.isNaN(f.getTime())) start = f;
    }
    if (dateTo) {
      const t = new Date(dateTo);
      if (!Number.isNaN(t.getTime())) {
        t.setHours(23, 59, 59, 999);
        end = t;
      }
    }
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  } else if (period === '6months') {
    start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    end = now;
  } else if (period === 'year') {
    start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    end = now;
  }

  const filter = {};
  if (start || end) {
    filter.issueDate = {};
    if (start) filter.issueDate.$gte = start;
    if (end) filter.issueDate.$lte = end;
  }
  return { filter, start, end };
}

async function getOverview(req, res, next) {
  try {
    await syncOverdueTransactions();
    const { filter: txDateFilter } = buildDateFilter(req.query);

    const [
      totalBooks,
      copyStats,
      totalMembers,
      activeMembers,
      booksOnLoan,
      overdueBooks,
      totalTransactions,
      fineAgg,
      settings,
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
      BorrowTransaction.countDocuments(txDateFilter),
      BorrowTransaction.aggregate([
        { $match: { status: 'returned', ...txDateFilter } },
        { $group: { _id: null, collectedFines: { $sum: '$fineAmount' } } },
      ]),
      LibrarySettings.getOrCreate(),
    ]);

    const copies = copyStats[0] || { totalCopies: 0, availableCopies: 0, issuedCopies: 0 };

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
        totalTransactions,
        collectedFines: Math.round((fineAgg[0]?.collectedFines || 0) * 100) / 100,
        currencySymbol: settings.currencySymbol,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getCategoryReports(req, res, next) {
  try {
    const { filter: txDateFilter } = buildDateFilter(req.query);

    const [booksByCategory, popularCategories] = await Promise.all([
      Book.aggregate([
        {
          $group: {
            _id: '$category',
            bookCount: { $sum: 1 },
            copyCount: { $sum: '$totalCopies' },
            availableCount: { $sum: '$availableCopies' },
          },
        },
        {
          $lookup: {
            from: 'categories',
            localField: '_id',
            foreignField: '_id',
            as: 'category',
          },
        },
        { $unwind: '$category' },
        {
          $project: {
            _id: 0,
            categoryId: '$_id',
            name: '$category.name',
            group: '$category.group',
            isPriorityTech: '$category.isPriorityTech',
            bookCount: 1,
            copyCount: 1,
            availableCount: 1,
          },
        },
        { $sort: { bookCount: -1, name: 1 } },
      ]),
      BorrowTransaction.aggregate([
        { $match: txDateFilter },
        {
          $lookup: {
            from: 'books',
            localField: 'book',
            foreignField: '_id',
            as: 'bookDoc',
          },
        },
        { $unwind: '$bookDoc' },
        {
          $group: {
            _id: '$bookDoc.category',
            borrowCount: { $sum: 1 },
          },
        },
        {
          $lookup: {
            from: 'categories',
            localField: '_id',
            foreignField: '_id',
            as: 'category',
          },
        },
        { $unwind: '$category' },
        {
          $project: {
            _id: 0,
            categoryId: '$_id',
            name: '$category.name',
            group: '$category.group',
            borrowCount: 1,
          },
        },
        { $sort: { borrowCount: -1, name: 1 } },
        { $limit: 10 },
      ]),
    ]);

    res.json({
      success: true,
      data: {
        booksByCategory,
        popularCategories,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getBorrowingTrends(req, res, next) {
  try {
    await syncOverdueTransactions();
    const monthsCount = req.query.period === '6months' ? 6 : 12;
    const categoryId = req.query.category && mongoose.isValidObjectId(req.query.category)
      ? new mongoose.Types.ObjectId(req.query.category)
      : null;

    const now = new Date();
    const months = [];
    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        issued: 0,
        returned: 0,
        overdue: 0,
      });
    }

    const startDate = new Date(now.getFullYear(), now.getMonth() - (monthsCount - 1), 1);

    let bookFilterIds = null;
    if (categoryId) {
      const catBooks = await Book.find({ category: categoryId }).select('_id');
      bookFilterIds = catBooks.map((b) => b._id);
    }

    const baseMatch = bookFilterIds ? { book: { $in: bookFilterIds } } : {};

    const [issuedAgg, returnedAgg, overdueBreakdown, topMembers] = await Promise.all([
      BorrowTransaction.aggregate([
        { $match: { ...baseMatch, issueDate: { $gte: startDate } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$issueDate' } },
            count: { $sum: 1 },
          },
        },
      ]),
      BorrowTransaction.aggregate([
        { $match: { ...baseMatch, returnDate: { $gte: startDate } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$returnDate' } },
            count: { $sum: 1 },
          },
        },
      ]),
      BorrowTransaction.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      BorrowTransaction.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: '$member',
            borrowCount: { $sum: 1 },
            overdueCount: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          },
        },
        {
          $lookup: {
            from: 'members',
            localField: '_id',
            foreignField: '_id',
            as: 'memberDoc',
          },
        },
        { $unwind: '$memberDoc' },
        {
          $project: {
            _id: 0,
            memberId: '$memberDoc.memberId',
            fullName: '$memberDoc.fullName',
            borrowCount: 1,
            overdueCount: 1,
          },
        },
        { $sort: { borrowCount: -1 } },
        { $limit: 8 },
      ]),
    ]);

    const monthMap = new Map(months.map((m) => [m.key, m]));
    for (const row of issuedAgg) {
      if (monthMap.has(row._id)) monthMap.get(row._id).issued = row.count;
    }
    for (const row of returnedAgg) {
      if (monthMap.has(row._id)) monthMap.get(row._id).returned = row.count;
    }

    const statusCounts = { issued: 0, returned: 0, overdue: 0 };
    for (const row of overdueBreakdown) {
      if (row._id in statusCounts) statusCounts[row._id] = row.count;
    }

    res.json({
      success: true,
      data: {
        monthly: months,
        statusBreakdown: statusCounts,
        memberActivity: topMembers,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getPopularBooks(req, res, next) {
  try {
    const { filter: txDateFilter } = buildDateFilter(req.query);
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 10));

    const items = await BorrowTransaction.aggregate([
      { $match: txDateFilter },
      {
        $group: {
          _id: '$book',
          borrowCount: { $sum: 1 },
        },
      },
      { $sort: { borrowCount: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'books',
          localField: '_id',
          foreignField: '_id',
          as: 'book',
        },
      },
      { $unwind: '$book' },
      {
        $lookup: {
          from: 'authors',
          localField: 'book.author',
          foreignField: '_id',
          as: 'author',
        },
      },
      {
        $lookup: {
          from: 'categories',
          localField: 'book.category',
          foreignField: '_id',
          as: 'category',
        },
      },
      {
        $project: {
          _id: 0,
          bookId: '$_id',
          title: '$book.title',
          isbn: '$book.isbn',
          authorName: { $ifNull: [{ $arrayElemAt: ['$author.fullName', 0] }, 'Unknown'] },
          categoryName: { $ifNull: [{ $arrayElemAt: ['$category.name', 0] }, 'General'] },
          totalCopies: '$book.totalCopies',
          availableCopies: '$book.availableCopies',
          borrowCount: 1,
        },
      },
    ]);

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

async function exportBooksReportCSV(_req, res, next) {
  try {
    const [books, borrowCounts] = await Promise.all([
      Book.find()
        .populate('author', 'fullName')
        .populate('category', 'name group')
        .sort({ title: 1 })
        .lean(),
      BorrowTransaction.aggregate([
        { $group: { _id: '$book', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(borrowCounts.map((c) => [String(c._id), c.count]));

    const csv = toCSV([
      ['Title', 'ISBN', 'Author', 'Category', 'Category Group', 'Shelf', 'Total Copies', 'Available', 'Issued', 'All-Time Borrows'],
      ...books.map((b) => [
        b.title,
        b.isbn,
        b.author?.fullName || '',
        b.category?.name || '',
        b.category?.group || '',
        b.shelfNumber || '',
        b.totalCopies,
        b.availableCopies,
        b.issuedCopies,
        countMap.get(String(b._id)) || 0,
      ]),
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rbn-library-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getOverview,
  getCategoryReports,
  getBorrowingTrends,
  getPopularBooks,
  exportBooksReportCSV,
};
