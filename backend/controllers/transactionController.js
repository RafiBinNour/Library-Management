'use strict';

const BorrowTransaction = require('../models/BorrowTransaction');
const LibrarySettings = require('../models/LibrarySettings');
const { AppError } = require('../middleware/errorHandler');
const { escapeRegex, toCSV, overdueDaysBetween, parsePagination } = require('../utils/helpers');
const {
  addCalendarDays,
  syncOverdueTransactions,
  calculateFine,
  issueBooks,
  returnBook,
} = require('../services/transactionService');

async function handleIssue(req, res, next) {
  try {
    const { memberId, bookIds, bookId, issueDate, dueDate, notes } = req.body;
    const ids = Array.isArray(bookIds) ? bookIds : bookId ? [bookId] : [];
    if (!memberId) throw new AppError('Member selection is required.', 400);
    if (!ids.length) throw new AppError('Select at least one book to issue.', 400);

    const transactions = await issueBooks({
      memberId,
      bookIds: ids,
      issueDate: issueDate || new Date(),
      dueDate,
      notes,
    });

    res.status(201).json({
      success: true,
      message: `Issued ${transactions.length} book${transactions.length === 1 ? '' : 's'} successfully.`,
      data: transactions,
    });
  } catch (err) {
    next(err);
  }
}

async function listIssued(req, res, next) {
  try {
    await syncOverdueTransactions();
    const settings = await LibrarySettings.getOrCreate();
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'all').trim();

    const filter = {
      status: status === 'overdue' ? 'overdue' : status === 'issued' ? 'issued' : { $in: ['issued', 'overdue'] },
    };

    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { transactionId: rx },
        { 'memberSnapshot.fullName': rx },
        { 'memberSnapshot.memberId': rx },
        { 'bookSnapshot.title': rx },
        { 'bookSnapshot.isbn': rx },
      ];
    }

    const items = await BorrowTransaction.find(filter)
      .populate('member', 'fullName memberId phone status')
      .populate('book', 'title isbn coverImage shelfNumber')
      .sort({ dueDate: 1 })
      .lean();

    const enriched = items.map((tx) => {
      const lateDays = overdueDaysBetween(tx.dueDate);
      const fineInfo = calculateFine(lateDays, settings, tx);
      const graceEndDate = tx.graceEndDate || addCalendarDays(tx.dueDate, fineInfo.graceDays);
      return {
        ...tx,
        lateDays,
        graceDays: fineInfo.graceDays,
        graceEndDate,
        inGracePeriod: fineInfo.inGracePeriod,
        graceDaysRemaining: fineInfo.graceDaysRemaining,
        chargeableDays: fineInfo.chargeableDays,
        estimatedFine: fineInfo.fineAmount,
      };
    });

    res.json({
      success: true,
      data: {
        items: enriched,
        fineRate: settings.dailyFineRate,
        fineGraceDays: settings.fineGraceDays || 0,
        maxFineAmount: settings.maxFineAmount || 0,
        currencySymbol: settings.currencySymbol,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function handleReturn(req, res, next) {
  try {
    const { transactionId, returnDate, notes } = req.body;
    if (!transactionId) throw new AppError('Transaction ID is required.', 400);

    const result = await returnBook({
      transactionId,
      returnDate: returnDate || new Date(),
      notes,
    });

    let message = 'Book returned successfully.';
    if (result.fineAmount > 0) {
      message = `Book returned (${result.chargeableDays}d chargeable · Fine ${result.currencySymbol}${result.fineAmount.toFixed(2)}).`;
    } else if (result.inGracePeriod) {
      message = `Book returned within ${result.graceDays}-day grace period — no fine charged.`;
    }

    res.json({
      success: true,
      message,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function listOverdue(_req, res, next) {
  try {
    await syncOverdueTransactions();
    const settings = await LibrarySettings.getOrCreate();
    const items = await BorrowTransaction.find({ status: 'overdue' })
      .populate('member', 'fullName memberId phone')
      .populate('book', 'title isbn')
      .sort({ dueDate: 1 })
      .lean();

    const enriched = items.map((tx) => {
      const lateDays = overdueDaysBetween(tx.dueDate);
      const fineInfo = calculateFine(lateDays, settings, tx);
      const graceEndDate = tx.graceEndDate || addCalendarDays(tx.dueDate, fineInfo.graceDays);
      return {
        ...tx,
        lateDays,
        graceDays: fineInfo.graceDays,
        graceEndDate,
        inGracePeriod: fineInfo.inGracePeriod,
        graceDaysRemaining: fineInfo.graceDaysRemaining,
        chargeableDays: fineInfo.chargeableDays,
        estimatedFine: fineInfo.fineAmount,
      };
    });

    res.json({
      success: true,
      data: {
        items: enriched,
        currencySymbol: settings.currencySymbol,
      },
    });
  } catch (err) {
    next(err);
  }
}

function buildHistoryFilter(query) {
  const filter = {};
  const search = String(query.search || '').trim();
  const status = String(query.status || 'all').trim();
  const member = String(query.member || '').trim();
  const book = String(query.book || '').trim();
  const dateFrom = String(query.dateFrom || '').trim();
  const dateTo = String(query.dateTo || '').trim();

  if (status && status !== 'all') filter.status = status;
  if (member && member !== 'all') filter.member = member;
  if (book && book !== 'all') filter.book = book;

  if (dateFrom || dateTo) {
    filter.issueDate = {};
    if (dateFrom) {
      const from = new Date(dateFrom);
      if (!Number.isNaN(from.getTime())) filter.issueDate.$gte = from;
    }
    if (dateTo) {
      const to = new Date(dateTo);
      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        filter.issueDate.$lte = to;
      }
    }
    if (!Object.keys(filter.issueDate).length) delete filter.issueDate;
  }

  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { transactionId: rx },
      { 'memberSnapshot.fullName': rx },
      { 'memberSnapshot.memberId': rx },
      { 'bookSnapshot.title': rx },
      { 'bookSnapshot.isbn': rx },
    ];
  }

  return filter;
}

async function listHistory(req, res, next) {
  try {
    await syncOverdueTransactions();
    const { page, limit, skip } = parsePagination(req.query, 15, 100);
    const filter = buildHistoryFilter(req.query);

    const sortMap = {
      issueDate_desc: { issueDate: -1, createdAt: -1 },
      issueDate_asc: { issueDate: 1, createdAt: 1 },
      dueDate_asc: { dueDate: 1 },
      dueDate_desc: { dueDate: -1 },
    };
    const sort = sortMap[req.query.sort] || sortMap.issueDate_desc;

    const [items, total, settings] = await Promise.all([
      BorrowTransaction.find(filter)
        .populate('member', 'fullName memberId status')
        .populate('book', 'title isbn')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      BorrowTransaction.countDocuments(filter),
      LibrarySettings.getOrCreate(),
    ]);

    res.json({
      success: true,
      data: {
        items,
        currencySymbol: settings.currencySymbol,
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

async function exportHistoryCSV(req, res, next) {
  try {
    await syncOverdueTransactions();
    const filter = buildHistoryFilter(req.query);
    const items = await BorrowTransaction.find(filter).sort({ issueDate: -1 }).lean();

    const csv = toCSV([
      ['Transaction ID', 'Member ID', 'Member Name', 'Book Title', 'ISBN', 'Issue Date', 'Due Date', 'Return Date', 'Status', 'Fine'],
      ...items.map((tx) => [
        tx.transactionId,
        tx.memberSnapshot?.memberId || '',
        tx.memberSnapshot?.fullName || '',
        tx.bookSnapshot?.title || '',
        tx.bookSnapshot?.isbn || '',
        tx.issueDate ? new Date(tx.issueDate).toISOString().slice(0, 10) : '',
        tx.dueDate ? new Date(tx.dueDate).toISOString().slice(0, 10) : '',
        tx.returnDate ? new Date(tx.returnDate).toISOString().slice(0, 10) : '',
        tx.status,
        Number(tx.fineAmount || 0).toFixed(2),
      ]),
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rbn-borrowing-history.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  handleIssue,
  listIssued,
  handleReturn,
  listOverdue,
  listHistory,
  exportHistoryCSV,
};
