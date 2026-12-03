'use strict';

/**
 * Standalone Category Seed Script
 * Seeds all Programming Languages, Software Development, Advanced Technology,
 * and General categories into MongoDB without creating fake books or members.
 */

require('dotenv').config();

const mongoose = require('mongoose');
const { connectDatabase } = require('../backend/config/database');
const Category = require('../backend/models/Category');
const { DEFAULT_CATEGORIES } = require('../backend/utils/defaultCategories');

async function main() {
  await connectDatabase();

  let added = 0;
  for (const item of DEFAULT_CATEGORIES) {
    const exists = await Category.exists({ name: item.name });
    if (!exists) {
      await Category.create(item);
      added += 1;
    }
  }

  console.log(`[Categories] Seeded ${added} new categories (total catalog: ${DEFAULT_CATEGORIES.length}).`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[Categories] Error:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
