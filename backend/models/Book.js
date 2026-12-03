'use strict';

const mongoose = require('mongoose');

const bookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Book title is required.'],
      trim: true,
      maxlength: [220, 'Title cannot exceed 220 characters.'],
      index: true,
    },
    isbn: {
      type: String,
      required: [true, 'ISBN is required.'],
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: [20, 'ISBN cannot exceed 20 characters.'],
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Author',
      required: [true, 'Author is required.'],
      index: true,
    },
    publisher: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Publisher cannot exceed 150 characters.'],
    },
    publicationYear: {
      type: Number,
      min: [1450, 'Publication year must be 1450 or later.'],
      max: [2100, 'Publication year cannot exceed 2100.'],
      default: null,
      index: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category is required.'],
      index: true,
    },
    language: {
      type: String,
      trim: true,
      default: 'English',
      maxlength: [60, 'Language cannot exceed 60 characters.'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [3000, 'Description cannot exceed 3000 characters.'],
    },
    coverImage: {
      type: String,
      default: '',
    },
    shelfNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Shelf number cannot exceed 50 characters.'],
    },
    totalCopies: {
      type: Number,
      required: [true, 'Total copies is required.'],
      min: [0, 'Total copies cannot be negative.'],
      max: [10000, 'Total copies cannot exceed 10,000.'],
      validate: {
        validator: Number.isInteger,
        message: 'Total copies must be a whole number.',
      },
    },
    availableCopies: {
      type: Number,
      required: true,
      min: [0, 'Available copies cannot be negative.'],
      validate: {
        validator: Number.isInteger,
        message: 'Available copies must be a whole number.',
      },
      index: true,
    },
    issuedCopies: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Issued copies cannot be negative.'],
      validate: {
        validator: Number.isInteger,
        message: 'Issued copies must be a whole number.',
      },
    },
    price: {
      type: Number,
      min: [0, 'Price cannot be negative.'],
      default: 0,
    },
    availabilityPolicy: {
      type: String,
      enum: ['available', 'reference-only'],
      default: 'available',
      index: true,
    },
    dateAdded: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

// Enforce invariant: totalCopies === availableCopies + issuedCopies
bookSchema.pre('validate', function enforceQuantityInvariant(next) {
  if (this.issuedCopies === undefined || this.issuedCopies === null) {
    this.issuedCopies = 0;
  }
  if (this.availableCopies === undefined || this.availableCopies === null) {
    this.availableCopies = Math.max(0, (this.totalCopies || 0) - this.issuedCopies);
  }
  if (this.totalCopies !== this.availableCopies + this.issuedCopies) {
    this.invalidate(
      'totalCopies',
      `Book copy invariant violated: totalCopies (${this.totalCopies}) must equal availableCopies (${this.availableCopies}) + issuedCopies (${this.issuedCopies}).`
    );
  }
  next();
});

bookSchema.index({ title: 'text', isbn: 'text', publisher: 'text', shelfNumber: 'text' });

module.exports = mongoose.model('Book', bookSchema);
