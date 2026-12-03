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
 * Adds a non-negative integer number of days to a Date without mutating the input.
 */
function addCalendarDays(dateVal, days = 0) {
  const d = new Date(dateVal);
  d.setDate(d.getDate() + Math.max(0, parseInt(days, 10) || 0));
  return d;
}

/**
 * Computes overdue fine and grace-period breakdown from late days, LibrarySettings,
 * and an optional BorrowTransaction (which stores the graceDays captured at issue time).
 *
 * Rule:
 * - Days 1..graceDays after dueDate => inGracePeriod = true, chargeableDays = 0, fineAmount = 0.
 * - Days > graceDays after dueDate => chargeableDays = lateDays - graceDays, fine = chargeableDays * dailyFineRate (capped if maxFineAmount > 0).
 */
function calculateFine(lateDays, settings, tx = null) {
  const daysPastDue = Math.max(0, Number(lateDays || 0));
  const hasTxGrace = tx && typeof tx.graceDays === 'number' && Number.isFinite(tx.graceDays);
  const graceDays = Math.max(0, hasTxGrace ? tx.graceDays : Number(settings?.fineGraceDays || 0));
  const chargeableDays = Math.max(0, daysPastDue - graceDays);
  const inGracePeriod = daysPastDue > 0 && chargeableDays === 0;
  const graceDaysRemaining = daysPastDue > 0 ? Math.max(0, graceDays - daysPastDue) : graceDays;

  const dailyRate = Math.max(0, Number(settings?.dailyFineRate || 0));
  let fineAmount = chargeableDays > 0 ? Math.round(chargeableDays * dailyRate * 100) / 100 : 0;
  const maxFine = Math.max(0, Number(settings?.maxFineAmount || 0));
  if (maxFine > 0 && fineAmount > maxFine) {
    fineAmount = Math.round(maxFine * 100) / 100;
  }

  return {
    graceDays,
    chargeableDays,
    inGracePeriod,
    graceDaysRemaining,
    fineAmount,
  };
}

/**
 * Marks any issued transactions past their due date + grace period as 'overdue'
 * and ensures overdue notifications exist without duplicating them.
 * Transactions still inside their Grace Period remain 'issued' with zero fine.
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

  const settings = await LibrarySettings.getCached();

  const pastDueIssued = await BorrowTransaction.find({
    status: 'issued',
    dueDate: { $lt: startOfToday },
  })
    .select('_id transactionId memberSnapshot bookSnapshot dueDate graceDays graceEndDate')
    .lean();

  if (!pastDueIssued.length) return;

  // Only transition loans whose grace period has actually ended
  const newlyOverdue = pastDueIssued.filter((tx) => {
    const lateDays = overdueDaysBetween(tx.dueDate, startOfToday);
    const { chargeableDays } = calculateFine(lateDays, settings, tx);
    return chargeableDays > 0;
  });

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
          message: `“${tx.bookSnapshot?.title || 'Book'}” borrowed by ${tx.memberSnapshot?.fullName || 'Member'} is past its due date and grace period.`,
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
 * Strictly enforces latest saved LibrarySettings (maxBooksPerMember, defaultBorrowDays,
 * fineGraceDays, allowOverdueBorrowing, reference-only policy) and guarantees:
 * totalCopies === availableCopies + issuedCopies, with zero risk of negative stock.
 */
async function issueBooks({ memberId, bookIds, issueDate, dueDate, notes = '' }) {
  const uniqueBookIds = [...new Set(bookIds.map((id) => String(id)))];
  if (!uniqueBookIds.length) {
    throw new AppError('Select at least one book to issue.', 400);
  }

  // Always read fresh LibrarySettings from MongoDB so newly saved lending rules apply immediately
  const settings = await LibrarySettings.getOrCreate();

  const parsedIssue = issueDate ? new Date(issueDate) : new Date();
  if (Number.isNaN(parsedIssue.getTime())) {
    throw new AppError('Valid issue date is required.', 400);
  }

  const parsedDue = dueDate
    ? new Date(dueDate)
    : addCalendarDays(parsedIssue, settings.defaultBorrowDays || 14);
  if (Number.isNaN(parsedDue.getTime())) {
    throw new AppError('Valid due date is required.', 400);
  }
  if (parsedDue <= parsedIssue) {
    throw new AppError('Due date must be after the issue date.', 400);
  }

  await syncOverdueTransactions(true);

  const member = await Member.findById(memberId);
  if (!member) {
    throw new AppError('Selected member not found.', 404);
  }
  if (member.status !== 'active') {
    throw new AppError(
      `Cannot issue books to ${member.fullName} because membership status is "${member.status}".`,
      400
    );
  }

  const activeMemberLoans = await BorrowTransaction.find({
    member: member._id,
    status: { $in: ['issued', 'overdue'] },
  });

  if (!settings.allowOverdueBorrowing && activeMemberLoans.some((l) => l.status === 'overdue')) {
    throw new AppError(
      'This member has overdue books past their grace period. Return them before borrowing more.',
      400
    );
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

  const graceDays = Math.max(0, parseInt(settings.fineGraceDays, 10) || 0);
  const graceEndDate = addCalendarDays(parsedDue, graceDays);

  const useTx = await supportsTransactions();
  const createdTransactions = [];
  const decrementedBookIds = [];

  const runWork = async (session = null) => {
    const opts = session ? { session } : {};

    for (const bId of uniqueBookIds) {
      // Atomic stock & policy guard: only succeeds if availableCopies >= 1 and NOT reference-only
      const updatedBook = await Book.findOneAndUpdate(
        {
          _id: bId,
          availableCopies: { $gte: 1 },
          availabilityPolicy: { $ne: 'reference-only' },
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
        if (existing.availabilityPolicy === 'reference-only') {
          throw new AppError(`“${existing.title}” is marked Reference Only and cannot be issued.`, 400);
        }
        throw new AppError(`“${existing.title}” currently has no available copies in stock.`, 409);
      }

      decrementedBookIds.push(updatedBook._id);

      const initialLateDays = overdueDaysBetween(parsedDue);
      const { chargeableDays } = calculateFine(initialLateDays, settings, { graceDays });
      const status = chargeableDays > 0 ? 'overdue' : 'issued';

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
            graceDays,
            graceEndDate,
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
    const graceNote = graceDays > 0 ? ` (+${graceDays}d grace)` : '';
    await recordActivity({
      type: 'book_issued',
      title: `Issued “${tx.bookSnapshot.title}”`,
      description: `Issued to ${member.fullName} (${member.memberId}) · Due ${parsedDue.toISOString().slice(0, 10)}${graceNote}`,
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
 * Returns an active (issued or overdue) transaction atomically.
 * Prevents double returns, respects Grace Period for fine calculation,
 * and restores book stock while strictly preserving quantity invariants.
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
  const { graceDays, chargeableDays, inGracePeriod, fineAmount } = calculateFine(
    lateDays,
    settings,
    existingTx
  );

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

    // Restore book copy count atomically without ever exceeding totalCopies or going negative
    await Book.findOneAndUpdate(
      {
        _id: updatedTx.book,
        issuedCopies: { $gte: 1 },
        $expr: { $lt: ['$availableCopies', '$totalCopies'] },
      },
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

  let returnDetail = ' (on time)';
  if (fineAmount > 0) {
    returnDetail = ` (${chargeableDays} chargeable day${chargeableDays === 1 ? '' : 's'} · Fine ${settings.currencySymbol}${fineAmount.toFixed(2)})`;
  } else if (inGracePeriod) {
    returnDetail = ` (within ${graceDays}-day grace period · No fine)`;
  }

  await recordActivity({
    type: 'book_returned',
    title: `Returned “${updatedTx.bookSnapshot?.title || 'Book'}”`,
    description: `Returned by ${updatedTx.memberSnapshot?.fullName || 'Member'}${returnDetail}`,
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
    graceDays,
    chargeableDays,
    inGracePeriod,
    fineAmount,
    currencySymbol: settings.currencySymbol,
  };
}

module.exports = {
  addCalendarDays,
  syncOverdueTransactions,
  calculateFine,
  issueBooks,
  returnBook,
};
