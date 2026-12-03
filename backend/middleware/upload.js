'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { AppError } = require('./errorHandler');

const IS_SERVERLESS = Boolean(process.env.VERCEL);
const UPLOAD_ROOT = IS_SERVERLESS
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, '..', '..', 'uploads');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function createImageUpload(subfolder = 'book-covers') {
  const destDir = path.join(UPLOAD_ROOT, subfolder);
  fs.mkdirSync(destDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      cb(null, destDir);
    },
    filename(_req, file, cb) {
      const ext = MIME_TO_EXT[file.mimetype] || '.jpg';
      const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      cb(null, unique);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: 3 * 1024 * 1024, // 3 MB
      files: 1,
    },
    fileFilter(_req, file, cb) {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        return cb(new AppError('Only JPEG, PNG, WebP, and GIF images are allowed.', 400));
      }
      return cb(null, true);
    },
  });
}

function toPublicUploadPath(subfolder, filename) {
  return `/uploads/${subfolder}/${filename}`;
}

function removeUploadedFile(publicPath) {
  if (!publicPath || typeof publicPath !== 'string' || !publicPath.startsWith('/uploads/')) return;
  const rel = publicPath.replace(/^\/uploads\//, '');
  const fullPath = path.resolve(UPLOAD_ROOT, rel);
  // Prevent path traversal outside uploads/
  if (!fullPath.startsWith(UPLOAD_ROOT)) return;
  fs.unlink(fullPath, () => {});
}

module.exports = {
  UPLOAD_ROOT,
  uploadBookCover: createImageUpload('book-covers'),
  uploadAvatar: createImageUpload('avatars'),
  uploadLogo: createImageUpload('logos'),
  toPublicUploadPath,
  removeUploadedFile,
};
