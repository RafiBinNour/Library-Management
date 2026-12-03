'use strict';

const Admin = require('../models/Admin');
const Category = require('../models/Category');
const LibrarySettings = require('../models/LibrarySettings');
const { DEFAULT_CATEGORIES } = require('../utils/defaultCategories');
const { AppError } = require('../middleware/errorHandler');
const { ensureStarterBooksSeeded } = require('./catalogSeedService');
const { invalidateAdminCache } = require('../middleware/auth');

let inFlightBootstrap = null;
let bootstrappedOwnerReady = false;

/**
 * Automatically bootstraps the single Library Owner account, default
 * LibrarySettings, and standard categories from environment variables
 * (ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_USERNAME, ADMIN_NAME) on a fresh
 * database — ideal for cloud/serverless deployments like Vercel where running
 * `npm run seed:admin` locally is inconvenient.
 *
 * If an owner account already exists, credentials are preserved (so in-app
 * password changes in Settings are never overwritten) unless
 * `ADMIN_SYNC_FROM_ENV=true` is explicitly set.
 */
async function ensureOwnerBootstrapped() {
  const forceSync = String(process.env.ADMIN_SYNC_FROM_ENV || '').toLowerCase() === 'true';
  if (bootstrappedOwnerReady && !forceSync) {
    return null;
  }

  if (inFlightBootstrap) {
    return inFlightBootstrap;
  }

  inFlightBootstrap = (async () => {
    const existingOwner = await Admin.findOne({ role: 'owner' }).select('+passwordHash');

    const envEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envUsername = String(process.env.ADMIN_USERNAME || '')
      .trim()
      .toLowerCase();
    const envName = String(process.env.ADMIN_NAME || 'Library Admin').trim();
    const envPassword = String(process.env.ADMIN_PASSWORD || '');

    // Already initialized and no explicit env sync requested
    if (existingOwner && !forceSync) {
      bootstrappedOwnerReady = true;
      return existingOwner;
    }

    // Nothing configured in env to bootstrap
    if (!envEmail && !envUsername) {
      return existingOwner;
    }

    if (!envPassword) {
      return existingOwner;
    }

    if (envPassword.length < 8) {
      throw new AppError(
        'ADMIN_PASSWORD environment variable must be at least 8 characters long.',
        500
      );
    }

    const resolvedEmail = envEmail || `${envUsername || 'admin'}@rbnslibrary.local`;
    const resolvedUsername =
      envUsername ||
      (envEmail ? envEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '') || 'admin' : 'admin');

    let owner = existingOwner;

    if (!owner) {
      const passwordHash = await Admin.hashPassword(envPassword);
      try {
        owner = await Admin.create({
          name: envName || 'Library Admin',
          username: resolvedUsername,
          email: resolvedEmail,
          passwordHash,
          role: 'owner',
        });
        console.log(`[Bootstrap] Created initial owner from env: ${owner.email}`);
      } catch (err) {
        if (err && err.code === 11000) {
          owner = await Admin.findOne({ role: 'owner' }).select('+passwordHash');
        } else {
          throw err;
        }
      }
    } else if (forceSync) {
      const passwordAlreadyMatches = await owner.comparePassword(envPassword);
      const needsUpdate =
        owner.email !== resolvedEmail ||
        owner.username !== resolvedUsername ||
        owner.name !== envName ||
        !passwordAlreadyMatches;

      if (needsUpdate) {
        owner.name = envName || owner.name;
        owner.username = resolvedUsername;
        owner.email = resolvedEmail;
        if (!passwordAlreadyMatches) {
          owner.passwordHash = await Admin.hashPassword(envPassword);
        }
        await owner.save();
        invalidateAdminCache(owner._id);
        console.log(`[Bootstrap] Synced owner account from env: ${owner.email}`);
      }
    }

    // Ensure singleton LibrarySettings exists
    await LibrarySettings.getOrCreate();

    // Seed default categories only if the collection is completely empty
    const categoryCount = await Category.countDocuments();
    if (categoryCount === 0) {
      try {
        await Category.insertMany(DEFAULT_CATEGORIES, { ordered: false });
        console.log(`[Bootstrap] Seeded ${DEFAULT_CATEGORIES.length} standard categories.`);
      } catch (err) {
        // Ignore duplicate key errors on concurrent cold starts
        if (!err || err.code !== 11000) {
          console.error('[Bootstrap] Category seed warning:', err.message);
        }
      }
    }

    // Seed starter books catalog once
    await ensureStarterBooksSeeded();

    if (owner) bootstrappedOwnerReady = true;
    return owner;
  })().finally(() => {
    inFlightBootstrap = null;
  });

  return inFlightBootstrap;
}

module.exports = { ensureOwnerBootstrapped };
