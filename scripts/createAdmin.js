'use strict';

/**
 * Secure Owner/Admin Account Seed Script
 * Creates the single Library Owner account, initializes default LibrarySettings,
 * and seeds the Programming & Library Category catalog into MongoDB.
 *
 * Usage:
 *   npm run seed:admin
 *
 * Credentials can be configured via .env:
 *   ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD
 */

require('dotenv').config();

const readline = require('readline');
const mongoose = require('mongoose');
const { connectDatabase } = require('../backend/config/database');
const Admin = require('../backend/models/Admin');
const Category = require('../backend/models/Category');
const LibrarySettings = require('../backend/models/LibrarySettings');
const { DEFAULT_CATEGORIES } = require('../backend/utils/defaultCategories');

function ask(rl, question, defaultValue = '') {
  return new Promise((resolve) => {
    const suffix = defaultValue ? ` (${defaultValue})` : '';
    rl.question(`${question}${suffix}: `, (answer) => {
      resolve(answer.trim() || defaultValue);
    });
  });
}

async function main() {
  await connectDatabase();

  const existingAdmin = await Admin.findOne({ role: 'owner' });

  let name = process.env.ADMIN_NAME || 'Library Admin';
  let username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let email = (process.env.ADMIN_EMAIL || 'admin@rbnslibrary.local').toLowerCase();
  let password = process.env.ADMIN_PASSWORD || '';

  // Prompt interactively when TTY is available and password wasn't explicitly passed via CLI flag
  if (process.stdin.isTTY && !process.argv.includes('--non-interactive')) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log('\n=== RBN\'s Library Workspace — Owner Account Setup ===\n');
    name = await ask(rl, 'Owner full name', name);
    username = (await ask(rl, 'Owner username', username)).toLowerCase();
    email = (await ask(rl, 'Owner email', email)).toLowerCase();
    password = await ask(rl, 'Owner password (min 8 chars)', password || 'ChangeMe123!');
    rl.close();
  }

  if (!password || password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long.');
  }

  const passwordHash = await Admin.hashPassword(password);

  if (existingAdmin) {
    existingAdmin.name = name;
    existingAdmin.username = username;
    existingAdmin.email = email;
    existingAdmin.passwordHash = passwordHash;
    await existingAdmin.save();
    console.log(`[Seed] Updated existing owner account: ${existingAdmin.username} (${existingAdmin.email})`);
  } else {
    const created = await Admin.create({
      name,
      username,
      email,
      passwordHash,
      role: 'owner',
    });
    console.log(`[Seed] Created owner account: ${created.username} (${created.email})`);
  }

  // Ensure default LibrarySettings singleton exists
  await LibrarySettings.getOrCreate();
  console.log('[Seed] Verified default LibrarySettings document.');

  // Seed Programming & General categories (idempotent, no fake books/members)
  let insertedCategories = 0;
  for (const cat of DEFAULT_CATEGORIES) {
    const exists = await Category.exists({ name: cat.name });
    if (!exists) {
      await Category.create(cat);
      insertedCategories += 1;
    }
  }
  console.log(
    `[Seed] Categories ready (${insertedCategories} newly added, ${DEFAULT_CATEGORIES.length} standard categories total).`
  );

  await mongoose.disconnect();
  console.log('[Seed] Done.\n');
}

main().catch(async (err) => {
  console.error('[Seed] Error:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
