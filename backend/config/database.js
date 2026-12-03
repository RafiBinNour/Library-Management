'use strict';

const mongoose = require('mongoose');

/**
 * Connect to MongoDB using Mongoose.
 * Throws if MONGODB_URI is missing or connection fails.
 */
async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not defined. Copy .env.example to .env and set your MongoDB connection string.'
    );
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`[MongoDB] Connected to database: ${mongoose.connection.name}`);
  return mongoose.connection;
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
