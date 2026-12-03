'use strict';

const mongoose = require('mongoose');

let cachedPromise = null;

/**
 * Connect to MongoDB using Mongoose with connection caching for serverless
 * environments (e.g., Vercel) as well as long-lived Node servers.
 * Throws if MONGODB_URI is missing or connection fails.
 */
async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not defined. Add MONGODB_URI to your .env file (or hosting environment variables).'
    );
  }

  if (!cachedPromise) {
    mongoose.set('strictQuery', true);

    cachedPromise = mongoose
      .connect(uri, {
        autoIndex: true,
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => {
        console.log(`[MongoDB] Connected to database: ${m.connection.name}`);
        return m.connection;
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }

  return cachedPromise;
}

/**
 * Detect whether the connected MongoDB deployment supports multi-document
 * transactions (replica set or sharded cluster). Standalone MongoDB instances
 * fall back safely to atomic single-document findOneAndUpdate operations.
 */
async function supportsTransactions() {
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    return Boolean(info.setName || info.msg === 'isdbgrid');
  } catch {
    return false;
  }
}

module.exports = {
  connectDatabase,
  supportsTransactions,
};
