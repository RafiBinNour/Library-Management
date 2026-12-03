'use strict';

const mongoose = require('mongoose');
const Book = require('../models/Book');
const Member = require('../models/Member');
const BorrowTransaction = require('../models/BorrowTransaction');
const LibrarySettings = require('../models/LibrarySettings');
const { supportsTransactions } = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const { generateTransactionId, overdueDaysBetween } = require('../utils/helpers');
const { recordActivity } = require('./activityService');

let lastOverdueSyncAt = 0;
const OVERDUE_SYNC_TTL_MS = 60 * 1000;

/**
 * Marks any issued transactions past due date as 'overdue' and ensures
 * overdue notifications exist without duplicating them.
 * Throttled in-memory to at most once every 60s unless `force` is true.
 */
async function syncOverdueTransactions(force = false) {
  const now = Date.now();
  if (!force && now - lastOverdueSyncAt < OVERDUE_SYNC_TTL_MS) {
    return;
  }
  lastOverdueSyncAt = now;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const newlyOverdue = await BorrowTransaction.find({
    status: 'issued',
    dueDate: { $lt: startOfToday },
  }).select('_id transactionId memberSnapshot bookSnapshot dueDate').lean();

  if (newlyOverdue.length > 0) {
    const ids = newlyOverdue.map((t) => t._id);
    await BorrowTransaction.updateMany(
      { _id: { $in: ids }, status: 'issued' },
      { $set: { status: 'overdue' } }
    );

    const Notification = require('../models/Notification');
    for (const tx of newlyOverdue) {
      const exists = await Notification.exists({
        type: 'overdue',
        relatedId: tx._id.toString(),
      });
      if (!exists) {
        await Notification.create({
          type: 'overdue',
          title: 'Book overdue',
          message: `“${tx.bookSnapshot?.title || 'Book'}” borrowed by ${tx.memberSnapshot?.fullName || 'Member'} is past its due date.`,
          link: '/return-books.html',
          relatedId: tx._id.toString(),
        });
      }
    }
  }
}

/**
 * Issues one or more books to an active member using atomic copy decrements
 * (and MongoDB multi-document transactions when supported by the deployment).
 * Strictly preserves: totalCopies === availableCopies + issuedCopies.
 */
async function issueBooks({ memberId, bookIds, issueDate, dueDate, notes = '' }) {
  const uniqueBookIds = [...new Set(bookIds.map((id) => String(id)))];
  if (!uniqueBookIds.length) {
    throw new AppError('Select at least one book to issue.', 400);
  }

  const parsedIssue = new Date(issueDate);
  const parsedDue = new Date(dueDate);
  if (Number.isNaN(parsedIssue.getTime()) || Number.isNaN(parsedDue.getTime())) {
    throw new AppError('Valid issue date and due date are required.', 400);
  }
  if (parsedDue <= parsedIssue) {
    throw new AppError('Due date must be after the issue date.', 400);
  }

  await syncOverdueTransactions();

  const settings = await LibrarySettings.getOrCreate();
  const member = await Member.findById(memberId);
  if (!member) {
    throw new AppError('Selected member not found.', 404);
  }
  if (member.status !== 'active') {
    throw new AppError(`Cannot issue books to ${member.fullName} because membership status is "${member.status}".`, 400);
  }

  const activeMemberLoans = await BorrowTransaction.find({
    member: member._id,
    status: { $in: ['issued', 'overdue'] },
  });

  if (!settings.allowOverdueBorrowing && activeMemberLoans.some((l) => l.status === 'overdue')) {
    throw new AppError('This member has overdue books that must be returned before borrowing more.', 400);
  }

  if (activeMemberLoans.length + uniqueBookIds.length > settings.maxBooksPerMember) {
    throw new AppError(
      `Borrowing limit exceeded. Maximum allowed active books per member is ${settings.maxBooksPerMember} (currently holds ${activeMemberLoans.length}).`,
      400
    );
  }

  const activeBookIdSet = new Set(activeMemberLoans.map((l) => l.book.toString()));
  for (const bId of uniqueBookIds) {
    if (activeBookIdSet.has(bId)) {
      throw new AppError('This member already holds an active loan for one of the selected books.', 400);
    }
  }

  const useTx = await supportsTransactions();
  const createdTransactions = [];
  const decrementedBookIds = [];

  const runWork = async (session = null) => {
    const opts = session ? { session } : {};

    for (const bId of uniqueBookIds) {
      // Atomic stock decrement: only succeeds if availableCopies >= 1
      const updatedBook = await Book.findOneAndUpdate(
        {
          _id: bId,
          availableCopies: { $gte: 1 },
        },
        {
          $inc: { availableCopies: -1, issuedCopies: 1 },
        },
        { new: true, ...opts }
      ).populate('author', 'fullName');

      if (!updatedBook) {
        const existing = await Book.findById(bId, null, opts);
        if (!existing) {
          throw new AppError('One of the selected books no longer exists.', 404);
        }
        throw new AppError(`“${existing.title}” currently has no available copies.`, 409);
      }

      decrementedBookIds.push(updatedBook._id);

      const status = overdueDaysBetween(parsedDue) > 0 ? 'overdue' : 'issued';
      const [tx] = await BorrowTransaction.create(
        [
          {
            transactionId: generateTransactionId(),
            member: member._id,
            book: updatedBook._id,
            memberSnapshot: {
              memberId: member.memberId,
              fullName: member.fullName,
            },
            bookSnapshot: {
              title: updatedBook.title,
              isbn: updatedBook.isbn,
              authorName: updatedBook.author?.fullName || '',
            },
            issueDate: parsedIssue,
            dueDate: parsedDue,
            returnDate: null,
            status,
            fineAmount: 0,
            notes: String(notes || '').trim(),
          },
        ],
        opts
      );

      createdTransactions.push(tx);
    }
  };

  if (useTx) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await runWork(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    try {
      await runWork(null);
    } catch (err) {
      // Compensating rollback for standalone MongoDB
      if (createdTransactions.length > 0) {
        await BorrowTransaction.deleteMany({
          _id: { $in: createdTransactions.map((t) => t._id) },
        }).catch(() => {});
      }
      for (const bId of decrementedBookIds) {
        await Book.findOneAndUpdate(
          { _id: bId, issuedCopies: { $gte: 1 } },
          { $inc: { availableCopies: 1, issuedCopies: -1 } }
        ).catch(() => {});
      }
      throw err;
    }
  }

  for (const tx of createdTransactions) {
    await recordActivity({
      type: 'book_issued',
      title: `Issued “${tx.bookSnapshot.title}”`,
      description: `Issued to ${member.fullName} (${member.memberId}) · Due ${parsedDue.toISOString().slice(0, 10)}`,
      entityType: 'BorrowTransaction',
      entityId: tx._id,
      notify: {
        type: 'issue',
        title: 'Book issued',
        message: `“${tx.bookSnapshot.title}” issued to ${member.fullName} (${member.memberId}).`,
        link: '/return-books.html',
      },
    });
  }

  return createdTransactions;
}

/**
 * Computes overdue fine from late days and current LibrarySettings
 * (supports dailyFineRate, optional fineGraceDays, and optional maxFineAmount cap).
 */
function calculateFine(lateDays, settings) {
  const graceDays = Math.max(0, Number(settings?.fineGraceDays || 0));
  const chargeableDays = Math.max(0, Number(lateDays || 0) - graceDays);
  const dailyRate = Math.max(0, Number(settings?.dailyFineRate || 0));
  let fineAmount = Math.round(chargeableDays * dailyRate * 100) / 100;
  const maxFine = Math.max(0, Number(settings?.maxFineAmount || 0));
  if (maxFine > 0 && fineAmount > maxFine) {
    fineAmount = Math.round(maxFine * 100) / 100;
  }
  return { chargeableDays, fineAmount };
}

/**
 * Returns an active (issued or overdue) transaction atomically.
 * Prevents double returns and restores book stock while preserving invariant.
 */
async function returnBook({ transactionId, returnDate = new Date(), notes = '' }) {
  const parsedReturn = new Date(returnDate);
  if (Number.isNaN(parsedReturn.getTime())) {
    throw new AppError('Invalid return date.', 400);
  }

  const settings = await LibrarySettings.getOrCreate();

  // Locate transaction by _id or transactionId code
  const query = mongoose.isValidObjectId(transactionId)
    ? { _id: transactionId }
    : { transactionId: String(transactionId || '').toUpperCase() };

  const existingTx = await BorrowTransaction.findOne(query);
  if (!existingTx) {
    throw new AppError('Borrowing transaction not found.', 404);
  }
  if (existingTx.status === 'returned' || existingTx.returnDate) {
    throw new AppError('This book has already been returned.', 409);
  }

  const lateDays = overdueDaysBetween(existingTx.dueDate, parsedReturn);
  const { fineAmount } = calculateFine(lateDays, settings);

  const useTx = await supportsTransactions();
  let updatedTx = null;

  const runReturn = async (session = null) => {
    const opts = session ? { session } : {};
    // Atomic conditional update prevents concurrent double-return
    updatedTx = await BorrowTransaction.findOneAndUpdate(
      {
        _id: existingTx._id,
        status: { $in: ['issued', 'overdue'] },
        returnDate: null,
      },
      {
        $set: {
          status: 'returned',
          returnDate: parsedReturn,
          fineAmount,
          ...(notes ? { notes: String(notes).trim() } : {}),
        },
      },
      { new: true, ...opts }
    );

    if (!updatedTx) {
      throw new AppError('This book has already been returned.', 409);
    }

    // Restore book copy count atomically
    await Book.findOneAndUpdate(
      { _id: updatedTx.book, issuedCopies: { $gte: 1 } },
      { $inc: { availableCopies: 1, issuedCopies: -1 } },
      opts
    );
  };

  if (useTx) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await runReturn(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await runReturn(null);
  }

  await recordActivity({
    type: 'book_returned',
    title: `Returned “${updatedTx.bookSnapshot?.title || 'Book'}”`,
    description: `Returned by ${updatedTx.memberSnapshot?.fullName || 'Member'}${lateDays > 0 ? ` (${lateDays} day${lateDays === 1 ? '' : 's'} overdue · Fine ${settings.currencySymbol}${fineAmount.toFixed(2)})` : ' (on time)'}`,
    entityType: 'BorrowTransaction',
    entityId: updatedTx._id,
    notify: {
      type: 'return',
      title: 'Book returned',
      message: `“${updatedTx.bookSnapshot?.title || 'Book'}” returned by ${updatedTx.memberSnapshot?.fullName || 'Member'}.`,
      link: '/history.html',
    },
  });

  return {
    transaction: updatedTx,
    lateDays,
    fineAmount,
    currencySymbol: settings.currencySymbol,
  };
}

module.exports = {
  syncOverdueTransactions,
  calculateFine,
  issueBooks,
  returnBook,
};
