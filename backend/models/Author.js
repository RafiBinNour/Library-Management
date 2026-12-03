'use strict';

const mongoose = require('mongoose');

const authorSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Author full name is required.'],
      trim: true,
      maxlength: [150, 'Author name cannot exceed 150 characters.'],
      index: true,
    },
    biography: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Biography cannot exceed 2000 characters.'],
    },
    country: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Country cannot exceed 100 characters.'],
    },
    profileImage: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

authorSchema.index({ fullName: 'text', country: 'text' });

module.exports = mongoose.model('Author', authorSchema);
