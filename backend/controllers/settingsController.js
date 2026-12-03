'use strict';

const LibrarySettings = require('../models/LibrarySettings');
const { AppError } = require('../middleware/errorHandler');
const { toPublicUploadPath, removeUploadedFile } = require('../middleware/upload');
const { recordActivity } = require('../services/activityService');

async function getPublicBranding(_req, res, next) {
  try {
    const settings = await LibrarySettings.getCached();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      data: {
        libraryName: settings.libraryName || "RBN's Library Workspace",
        librarySubtitle:
          settings.librarySubtitle !== undefined ? settings.librarySubtitle : 'LIBRARY WORKSPACE',
        libraryLogo: settings.libraryLogo || '',
        description: settings.description || '',
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getSettings(_req, res, next) {
  try {
    const settings = await LibrarySettings.getOrCreate();
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const settings = await LibrarySettings.getOrCreate();

    if (req.body.libraryName !== undefined) {
      const name = String(req.body.libraryName).trim();
      if (!name) throw new AppError('Library name is required.', 400);
      settings.libraryName = name;
    }
    if (req.body.librarySubtitle !== undefined) {
      settings.librarySubtitle = String(req.body.librarySubtitle).trim().slice(0, 60);
    }
    if (req.body.address !== undefined) settings.address = String(req.body.address).trim();
    if (req.body.contactNumber !== undefined) settings.contactNumber = String(req.body.contactNumber).trim();
    if (req.body.email !== undefined) settings.email = String(req.body.email).trim().toLowerCase();
    if (req.body.description !== undefined) settings.description = String(req.body.description).trim();

    if (req.body.defaultBorrowDays !== undefined) {
      const days = parseInt(req.body.defaultBorrowDays, 10);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        throw new AppError('Default borrowing period must be between 1 and 365 days.', 400);
      }
      settings.defaultBorrowDays = days;
    }

    if (req.body.maxBooksPerMember !== undefined) {
      const maxBooks = parseInt(req.body.maxBooksPerMember, 10);
      if (!Number.isInteger(maxBooks) || maxBooks < 1 || maxBooks > 50) {
        throw new AppError('Maximum books per member must be between 1 and 50.', 400);
      }
      settings.maxBooksPerMember = maxBooks;
    }

    if (req.body.dailyFineRate !== undefined) {
      const fine = Number(req.body.dailyFineRate);
      if (!Number.isFinite(fine) || fine < 0 || fine > 100000) {
        throw new AppError('Daily fine rate must be a non-negative number (0 to 100,000).', 400);
      }
      settings.dailyFineRate = Math.round(fine * 100) / 100;
    }

    if (req.body.fineGraceDays !== undefined) {
      const grace = parseInt(req.body.fineGraceDays, 10);
      if (!Number.isInteger(grace) || grace < 0 || grace > 60) {
        throw new AppError('Fine grace period must be between 0 and 60 days.', 400);
      }
      settings.fineGraceDays = grace;
    }

    if (req.body.maxFineAmount !== undefined) {
      const maxFine = Number(req.body.maxFineAmount);
      if (!Number.isFinite(maxFine) || maxFine < 0 || maxFine > 1000000) {
        throw new AppError('Maximum fine cap must be 0 (no limit) or a positive amount.', 400);
      }
      settings.maxFineAmount = Math.round(maxFine * 100) / 100;
    }

    if (req.body.currencySymbol !== undefined) {
      const symbol = String(req.body.currencySymbol).trim();
      if (!symbol || symbol.length > 8) {
        throw new AppError('Currency symbol must be 1 to 8 characters.', 400);
      }
      settings.currencySymbol = symbol;
    }

    if (
      req.body.defaultBookAvailability &&
      ['available', 'reference-only'].includes(req.body.defaultBookAvailability)
    ) {
      settings.defaultBookAvailability = req.body.defaultBookAvailability;
    }

    if (req.body.allowOverdueBorrowing !== undefined) {
      settings.allowOverdueBorrowing =
        req.body.allowOverdueBorrowing === true || req.body.allowOverdueBorrowing === 'true';
    }

    if (req.file) {
      const oldLogo = settings.libraryLogo;
      settings.libraryLogo = toPublicUploadPath('logos', req.file.filename);
      if (oldLogo) removeUploadedFile(oldLogo);
    }

    await settings.save();

    await recordActivity({
      type: 'settings_updated',
      title: 'Updated library settings',
      description: `${settings.libraryName} · Fine ${settings.currencySymbol}${Number(settings.dailyFineRate || 0)}/day · ${settings.defaultBorrowDays}-day loan`,
      entityType: 'LibrarySettings',
      entityId: settings._id,
    });

    res.json({
      success: true,
      message: 'Library settings saved successfully.',
      data: settings,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('logos', req.file.filename));
    next(err);
  }
}

module.exports = {
  getPublicBranding,
  getSettings,
  updateSettings,
};
