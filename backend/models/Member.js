'use strict';

const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema(
  {
    memberId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    fullName: {
      type: String,
      required: [true, 'Member full name is required.'],
      trim: true,
      maxlength: [150, 'Full name cannot exceed 150 characters.'],
      index: true,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required.'],
      trim: true,
      maxlength: [30, 'Phone number cannot exceed 30 characters.'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: [160, 'Email cannot exceed 160 characters.'],
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Address cannot exceed 300 characters.'],
    },
    membershipDate: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
      index: true,
    },
    profileImage: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

memberSchema.index({ fullName: 'text', memberId: 'text', phone: 'text', email: 'text' });

module.exports = mongoose.model('Member', memberSchema);
