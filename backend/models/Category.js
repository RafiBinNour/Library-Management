'use strict';

const mongoose = require('mongoose');

const CATEGORY_GROUPS = [
  'Programming Languages',
  'Software Development',
  'Advanced Technology',
  'Other Categories',
];

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required.'],
      unique: true,
      trim: true,
      maxlength: [100, 'Category name cannot exceed 100 characters.'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    group: {
      type: String,
      enum: CATEGORY_GROUPS,
      default: 'Other Categories',
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters.'],
    },
    icon: {
      type: String,
      trim: true,
      default: 'book-open',
      maxlength: [40, 'Icon name cannot exceed 40 characters.'],
    },
    isPriorityTech: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

categorySchema.pre('validate', function generateSlug(next) {
  if (this.name && (!this.slug || this.isModified('name'))) {
    this.slug = this.name
      .toLowerCase()
      .replace(/c\+\+/g, 'cpp')
      .replace(/c#/g, 'csharp')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`;
  }
  this.isPriorityTech = this.group !== 'Other Categories';
  next();
});

categorySchema.statics.GROUPS = CATEGORY_GROUPS;

module.exports = mongoose.model('Category', categorySchema);
