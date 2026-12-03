'use strict';

const crypto = require('crypto');

/**
 * Generates a unique human-readable member ID (e.g. RBN-M1042A).
 */
function generateMemberId(sequenceHint = 0) {
  const num = String(sequenceHint + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `RBN-M${num}${suffix}`;
}

/**
 * Generates a unique human-readable transaction ID (e.g. TXN-20261203-A9F2).
 */
function generateTransactionId() {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TXN-${stamp}-${rand}`;
}

/**
 * Normalizes and validates ISBN-10 or ISBN-13 strings.
 */
function normalizeISBN(raw = '') {
  return String(raw).replace(/[\s-]/g, '').toUpperCase();
}

function isValidISBN(isbn) {
  return /^(?:\d{10}|\d{9}X|\d{13})$/.test(isbn);
}

/**
 * Escapes RegExp special characters for safe MongoDB regex search.
 */
function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Converts rows into Excel-safe UTF-8 CSV with CSV formula injection defense.
 */
function toCSV(rows) {
  return (
    '\ufeff' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            let s = String(cell ?? '');
            if (/^[\t\r\n ]*[=+@-]/.test(s)) s = `'${s}`;
            return `"${s.replace(/"/g, '""')}"`;
          })
          .join(',')
      )
      .join('\r\n')
  );
}

/**
 * Calculates whole days between start and end (midnight UTC comparison).
 */
function overdueDaysBetween(dueDate, compareDate = new Date()) {
  const due = new Date(dueDate);
  const now = new Date(compareDate);
  const dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const nowDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.round((nowDay - dueDay) / 86400000));
}

/**
 * Standard pagination metadata parser.
 */
function parsePagination(query, defaultLimit = 12, maxLimit = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

module.exports = {
  generateMemberId,
  generateTransactionId,
  normalizeISBN,
  isValidISBN,
  escapeRegex,
  toCSV,
  overdueDaysBetween,
  parsePagination,
};
