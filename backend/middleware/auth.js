'use strict';

const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');
const { connectDatabase } = require('../config/database');

const COOKIE_NAME = 'rbn_owner_token';
const ADMIN_CACHE_TTL_MS = 60 * 1000;
const adminCache = new Map();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set in .env and be at least 16 characters long.');
  }
  return secret;
}

function cacheAdmin(admin) {
  if (!admin || !admin._id) return;
  const plain = typeof admin.toObject === 'function' ? admin.toObject() : { ...admin };
  delete plain.passwordHash;
  adminCache.set(String(admin._id), {
    admin: plain,
    expiresAt: Date.now() + ADMIN_CACHE_TTL_MS,
  });
}

function invalidateAdminCache(adminId) {
  if (adminId) {
    adminCache.delete(String(adminId));
  } else {
    adminCache.clear();
  }
}

function signAuthToken(admin, rememberMe = false) {
  const expiresIn = rememberMe
    ? process.env.JWT_REMEMBER_EXPIRES_IN || '30d'
    : process.env.JWT_EXPIRES_IN || '1d';

  return jwt.sign(
    {
      sub: admin._id.toString(),
      role: admin.role,
      username: admin.username,
    },
    getJwtSecret(),
    { expiresIn }
  );
}

function isSecureCookie() {
  return (
    process.env.COOKIE_SECURE === 'true' ||
    ((process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)) &&
      process.env.COOKIE_SECURE !== 'false')
  );
}

function setAuthCookie(res, token, rememberMe = false) {
  const maxAgeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    maxAge: maxAgeMs,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
  });
}

/**
 * Fast, synchronous JWT verification (no DB round-trip).
 * Used for serving protected HTML shells instantly on page switches.
 */
function verifyJwtPayload(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;

  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (!payload || payload.role !== 'owner' || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

async function resolveAdminFromRequest(req) {
  const payload = verifyJwtPayload(req);
  if (!payload) return null;

  const adminId = String(payload.sub);
  const cached = adminCache.get(adminId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.admin;
  }

  try {
    if (process.env.NODE_ENV !== 'test' || process.env.MONGODB_URI) {
      await connectDatabase();
    }
    const admin = await Admin.findById(adminId).lean();
    if (!admin || admin.role !== 'owner') {
      adminCache.delete(adminId);
      return null;
    }
    cacheAdmin(admin);
    return admin;
  } catch {
    return null;
  }
}

/**
 * Protects all administrative API routes.
 */
async function requireApiAuth(req, res, next) {
  try {
    const admin = await resolveAdminFromRequest(req);
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in as the library owner.',
      });
    }
    req.admin = admin;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Protects all dashboard HTML pages — validates the signed HTTP-only JWT cookie
 * locally with zero DB latency so page transitions stay instantaneous.
 */
function requirePageAuth(req, res, next) {
  const payload = verifyJwtPayload(req);
  if (!payload) {
    return res.redirect('/login.html');
  }
  req.authPayload = payload;
  return next();
}

/**
 * Redirects already-authenticated owners away from /login.html to /.
 */
function redirectIfAuthenticated(req, res, next) {
  const payload = verifyJwtPayload(req);
  if (payload) {
    return res.redirect('/');
  }
  return next();
}

module.exports = {
  COOKIE_NAME,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  cacheAdmin,
  invalidateAdminCache,
  requireApiAuth,
  requirePageAuth,
  redirectIfAuthenticated,
};
