'use strict';

const Category = require('../models/Category');
const Author = require('../models/Author');
const Book = require('../models/Book');
const LibrarySettings = require('../models/LibrarySettings');
const { DEFAULT_CATEGORIES } = require('../utils/defaultCategories');
const { DEFAULT_BOOKS } = require('../utils/defaultBooks');

const CATALOG_SEED_VERSION = 2;

let seededVersionInProcess = 0;
let inFlightSeed = null;

/**
 * Idempotently seeds 10 categories × 10 curated books (100 books total)
 * along with their real Authors into MongoDB using batched queries.
 */
async function seedStarterBooks() {
  const categoryMetaByName = new Map(DEFAULT_CATEGORIES.map((c) => [c.name, c]));
  const neededCategoryNames = [...new Set(DEFAULT_BOOKS.map((b) => b.category))];

  // 1. Ensure all 10 target categories exist
  let existingCategories = await Category.find({ name: { $in: neededCategoryNames } }).lean();
  const categoryMap = new Map(existingCategories.map((c) => [c.name, c._id]));

  const missingCategories = neededCategoryNames
    .filter((name) => !categoryMap.has(name))
    .map((name) => {
      const meta = categoryMetaByName.get(name);
      return meta || { name, group: 'Software Development', icon: 'book-open', description: '' };
    });

  if (missingCategories.length) {
    try {
      const created = await Category.insertMany(missingCategories, { ordered: false });
      for (const c of created) categoryMap.set(c.name, c._id);
    } catch (err) {
      if (!err || err.code !== 11000) throw err;
    }
    existingCategories = await Category.find({ name: { $in: neededCategoryNames } }).lean();
    for (const c of existingCategories) categoryMap.set(c.name, c._id);
  }

  // 2. Ensure all Authors exist
  const uniqueAuthors = new Map();
  for (const b of DEFAULT_BOOKS) {
    if (!uniqueAuthors.has(b.author)) {
      uniqueAuthors.set(b.author, {
        fullName: b.author,
        country: b.country || '',
        biography: `Author of ${b.title} and contributor in ${b.category}.`,
      });
    }
  }

  const authorNames = [...uniqueAuthors.keys()];
  let existingAuthors = await Author.find({ fullName: { $in: authorNames } }).lean();
  const authorMap = new Map(existingAuthors.map((a) => [a.fullName, a._id]));

  const missingAuthors = authorNames
    .filter((name) => !authorMap.has(name))
    .map((name) => uniqueAuthors.get(name));

  let authorsCreated = 0;
  if (missingAuthors.length) {
    const createdAuthors = await Author.insertMany(missingAuthors, { ordered: false });
    authorsCreated = createdAuthors.length;
    for (const a of createdAuthors) authorMap.set(a.fullName, a._id);
  }

  // 3. Insert only missing books (checked by ISBN)
  const allIsbns = DEFAULT_BOOKS.map((b) => b.isbn.toUpperCase());
  const existingBooks = await Book.find({ isbn: { $in: allIsbns } }, { isbn: 1 }).lean();
  const existingIsbnSet = new Set(existingBooks.map((b) => b.isbn.toUpperCase()));

  const docsToInsert = [];
  for (const item of DEFAULT_BOOKS) {
    const isbn = item.isbn.toUpperCase();
    if (existingIsbnSet.has(isbn)) continue;

    const categoryId = categoryMap.get(item.category);
    const authorId = authorMap.get(item.author);
    if (!categoryId || !authorId) continue;

    docsToInsert.push({
      title: item.title,
      isbn,
      author: authorId,
      publisher: item.publisher || '',
      publicationYear: item.publicationYear || null,
      category: categoryId,
      language: 'English',
      description: item.description || '',
      shelfNumber: item.shelfNumber || '',
      totalCopies: item.totalCopies,
      availableCopies: item.totalCopies,
      issuedCopies: 0,
      price: item.price || 0,
      dateAdded: new Date(),
    });
  }

  let booksInserted = 0;
  if (docsToInsert.length) {
    try {
      const inserted = await Book.insertMany(docsToInsert, { ordered: false });
      booksInserted = inserted.length;
    } catch (err) {
      if (err && err.code === 11000 && Array.isArray(err.insertedDocs)) {
        booksInserted = err.insertedDocs.length;
      } else {
        throw err;
      }
    }
  }

  return {
    categoriesCount: neededCategoryNames.length,
    authorsCreated,
    booksInserted,
    totalCatalog: DEFAULT_BOOKS.length,
  };
}

/**
 * Atomically seeds the starter book catalog once per catalog version.
 * Safe under concurrent Vercel cold starts; upgrades existing v1 DBs cleanly
 * by inserting only missing ISBNs, and never re-adds books deleted later.
 */
async function ensureStarterBooksSeeded() {
  if (seededVersionInProcess >= CATALOG_SEED_VERSION) return null;
  if (inFlightSeed) return inFlightSeed;

  inFlightSeed = (async () => {
    await LibrarySettings.getOrCreate();

    const claimed = await LibrarySettings.findOneAndUpdate(
      {
        singletonKey: 'default',
        $or: [
          { starterBooksSeedVersion: { $lt: CATALOG_SEED_VERSION } },
          { starterBooksSeedVersion: { $exists: false } },
        ],
      },
      { $set: { starterBooksSeeded: true, starterBooksSeedVersion: CATALOG_SEED_VERSION } },
      { new: false }
    );

    if (!claimed) {
      seededVersionInProcess = CATALOG_SEED_VERSION;
      return null;
    }

    const previousVersion = Number(claimed.starterBooksSeedVersion || 0);

    try {
      const result = await seedStarterBooks();
      seededVersionInProcess = CATALOG_SEED_VERSION;
      console.log(
        `[CatalogSeed] v${CATALOG_SEED_VERSION} ready: ${result.booksInserted} new books added (${result.totalCatalog} total across ${result.categoriesCount} categories, ${result.authorsCreated} new authors).`
      );
      return result;
    } catch (err) {
      // Roll back the version if seeding failed so the next request retries
      await LibrarySettings.updateOne(
        { singletonKey: 'default' },
        { $set: { starterBooksSeedVersion: previousVersion } }
      ).catch(() => {});
      throw err;
    }
  })().finally(() => {
    inFlightSeed = null;
  });

  return inFlightSeed;
}

module.exports = {
  CATALOG_SEED_VERSION,
  seedStarterBooks,
  ensureStarterBooksSeeded,
};
