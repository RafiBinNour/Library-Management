'use strict';

/**
 * Seeds 10 categories × 10 curated books (100 books total) and their authors
 * into MongoDB idempotently.
 *
 * Usage:
 *   npm run seed:books
 */

require('dotenv').config();

const mongoose = require('mongoose');
const { connectDatabase } = require('../backend/config/database');
const { seedStarterBooks, CATALOG_SEED_VERSION } = require('../backend/services/catalogSeedService');
const LibrarySettings = require('../backend/models/LibrarySettings');

async function main() {
  await connectDatabase();
  const result = await seedStarterBooks();
  await LibrarySettings.getOrCreate();
  await LibrarySettings.updateOne(
    { singletonKey: 'default' },
    { $set: { starterBooksSeeded: true, starterBooksSeedVersion: CATALOG_SEED_VERSION } }
  );

  console.log(
    `[SeedBooks] Done — ${result.booksInserted} new books inserted (${result.totalCatalog} total in starter catalog across ${result.categoriesCount} categories, ${result.authorsCreated} new authors).`
  );
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[SeedBooks] Error:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
