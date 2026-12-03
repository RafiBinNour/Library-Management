'use strict';

const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        'book_added',
        'book_updated',
        'book_deleted',
        'category_added',
        'category_updated',
        'category_deleted',
        'author_added',
        'author_updated',
        'author_deleted',
        'member_added',
        'member_updated',
        'member_deleted',
        'book_issued',
        'book_returned',
        'settings_updated',
      ],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 400,
    },
    entityType: {
      type: String,
      enum: ['Book', 'Category', 'Author', 'Member', 'BorrowTransaction', 'LibrarySettings'],
      default: 'Book',
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
