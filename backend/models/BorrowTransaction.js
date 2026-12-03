'use strict';

const mongoose = require('mongoose');

const borrowTransactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: [true, 'Member is required.'],
      index: true,
    },
    book: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      required: [true, 'Book is required.'],
      index: true,
    },
    // Preserved snapshots ensure history remains readable even if records change later
    memberSnapshot: {
      memberId: { type: String, default: '' },
      fullName: { type: String, default: '' },
    },
    bookSnapshot: {
      title: { type: String, default: '' },
      isbn: { type: String, default: '' },
      authorName: { type: String, default: '' },
    },
    issueDate: {
      type: Date,
      required: [true, 'Issue date is required.'],
      index: true,
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required.'],
      index: true,
    },
    graceDays: {
      type: Number,
      min: 0,
      max: 60,
      default: 0,
    },
    graceEndDate: {
      type: Date,
      default: null,
      index: true,
    },
    returnDate: {
      type: Date,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['issued', 'returned', 'overdue'],
      default: 'issued',
      index: true,
    },
    fineAmount: {
      type: Number,
      min: 0,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Notes cannot exceed 500 characters.'],
    },
  },
  { timestamps: true }
);

borrowTransactionSchema.index({ status: 1, dueDate: 1 });
borrowTransactionSchema.index({ member: 1, book: 1, status: 1 });

module.exports = mongoose.model('BorrowTransaction', borrowTransactionSchema);
