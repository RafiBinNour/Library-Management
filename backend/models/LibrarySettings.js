'use strict';

const mongoose = require('mongoose');

const librarySettingsSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: 'default',
      unique: true,
      immutable: true,
    },
    libraryName: {
      type: String,
      required: true,
      trim: true,
      default: "RBN's Library Workspace",
      maxlength: 120,
    },
    libraryLogo: {
      type: String,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    contactNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      default: 'A modern owner-managed library workspace built for seamless organization.',
      maxlength: 600,
    },
    defaultBorrowDays: {
      type: Number,
      min: 1,
      max: 365,
      default: 14,
    },
    maxBooksPerMember: {
      type: Number,
      min: 1,
      max: 50,
      default: 5,
    },
    dailyFineRate: {
      type: Number,
      min: 0,
      max: 100000,
      default: 10,
    },
    currencySymbol: {
      type: String,
      trim: true,
      default: '৳',
      maxlength: 8,
    },
    defaultBookAvailability: {
      type: String,
      enum: ['available', 'reference-only'],
      default: 'available',
    },
    allowOverdueBorrowing: {
      type: Boolean,
      default: false,
    },
    starterBooksSeeded: {
      type: Boolean,
      default: false,
    },
    starterBooksSeedVersion: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

librarySettingsSchema.statics.getOrCreate = async function getOrCreate() {
  let doc = await this.findOne({ singletonKey: 'default' });
  if (!doc) {
    doc = await this.create({ singletonKey: 'default' });
  }
  return doc;
};

module.exports = mongoose.model('LibrarySettings', librarySettingsSchema);
