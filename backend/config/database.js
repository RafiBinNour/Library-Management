'use strict';

const mongoose = require('mongoose');

let cachedPromise = null;

/**
 * Connect to MongoDB using Mongoose with connection caching and tuned pool
 * settings for both Vercel serverless functions and long-lived Node servers.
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
        // Avoid running createIndex across every collection on every production cold start
        autoIndex: process.env.NODE_ENV !== 'production',
        maxPoolSize: 10,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 30000,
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
