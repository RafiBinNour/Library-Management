'use strict';

const Admin = require('../models/Admin');
const LibrarySettings = require('../models/LibrarySettings');
const BorrowTransaction = require('../models/BorrowTransaction');
const Notification = require('../models/Notification');
const {
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  cacheAdmin,
  invalidateAdminCache,
} = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { toPublicUploadPath, removeUploadedFile } = require('../middleware/upload');
const { ensureOwnerBootstrapped } = require('../services/bootstrapService');

function serializeAdmin(admin) {
  return {
    id: admin._id,
    name: admin.name,
    username: admin.username,
    email: admin.email,
    avatar: admin.avatar,
    role: admin.role,
    lastLoginAt: admin.lastLoginAt,
  };
}

async function fetchShellMeta() {
  const [settings, booksOnLoan, unreadNotifications] = await Promise.all([
    LibrarySettings.getCached(),
    BorrowTransaction.countDocuments({ status: { $in: ['issued', 'overdue'] } }),
    Notification.countDocuments({ isRead: false }),
  ]);
  return { settings, booksOnLoan, unreadNotifications };
}

async function login(req, res, next) {
  try {
    const identifier = String(req.body.identifier || req.body.username || req.body.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password || '');
    const rememberMe = Boolean(req.body.rememberMe);

    if (!identifier || !password) {
      throw new AppError('Please enter your username/email and password.', 400);
    }

    // Auto-initialize the single owner account from env vars on a fresh database
    await ensureOwnerBootstrapped();

    const admin = await Admin.findOne({
      $or: [{ username: identifier }, { email: identifier }],
    }).select('+passwordHash');

    if (!admin) {
      throw new AppError('Invalid credentials. Only the library owner can sign in.', 401);
    }

    const valid = await admin.comparePassword(password);
    if (!valid) {
      throw new AppError('Invalid credentials. Please check your password.', 401);
    }

    const now = new Date();
    const updateSet = { lastLoginAt: now };

    // Upgrade legacy 12-round bcrypt hashes to 10 rounds for ~4x faster future logins
    if (typeof admin.passwordHash === 'string' && /^\$2[aby]\$12\$/.test(admin.passwordHash)) {
      updateSet.passwordHash = await Admin.hashPassword(password);
    }

    admin.lastLoginAt = now;

    // Run login timestamp update and lightweight shell metadata fetch in parallel
    const [, shellMeta] = await Promise.all([
      Admin.updateOne({ _id: admin._id }, { $set: updateSet }),
      fetchShellMeta(),
    ]);

    cacheAdmin(admin);

    const token = signAuthToken(admin, rememberMe);
    setAuthCookie(res, token, rememberMe);

    res.json({
      success: true,
      message: 'Signed in successfully.',
      data: {
        admin: serializeAdmin(admin),
        ...shellMeta,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res) {
  if (req.admin?._id) invalidateAdminCache(req.admin._id);
  clearAuthCookie(res);
  res.json({ success: true, message: 'Signed out successfully.' });
}

async function me(req, res, next) {
  try {
    const shellMeta = await fetchShellMeta();
    res.json({
      success: true,
      data: {
        admin: serializeAdmin(req.admin),
        ...shellMeta,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();

    if (!name || !email) {
      throw new AppError('Owner name and email are required.', 400);
    }

    const admin = await Admin.findById(req.admin._id);
    if (!admin) throw new AppError('Owner account not found.', 404);

    admin.name = name;
    admin.email = email;

    if (req.file) {
      const oldAvatar = admin.avatar;
      admin.avatar = toPublicUploadPath('avatars', req.file.filename);
      if (oldAvatar) removeUploadedFile(oldAvatar);
    }

    await admin.save();
    cacheAdmin(admin);

    res.json({
      success: true,
      message: 'Owner profile updated.',
      data: { admin: serializeAdmin(admin) },
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('avatars', req.file.filename));
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword || !newPassword) {
      throw new AppError('Current password and new password are required.', 400);
    }
    if (newPassword.length < 8) {
      throw new AppError('New password must be at least 8 characters long.', 400);
    }

    const admin = await Admin.findById(req.admin._id).select('+passwordHash');
    if (!admin) throw new AppError('Owner account not found.', 404);

    const matches = await admin.comparePassword(currentPassword);
    if (!matches) {
      throw new AppError('Current password is incorrect.', 401);
    }

    admin.passwordHash = await Admin.hashPassword(newPassword);
    await admin.save();
    invalidateAdminCache(admin._id);

    const token = signAuthToken(admin, false);
    setAuthCookie(res, token, false);

    res.json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  logout,
  me,
  updateProfile,
  changePassword,
};
