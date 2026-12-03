'use strict';

/**
 * Recursively strips MongoDB operator keys (keys starting with '$' or containing '.')
 * to prevent NoSQL operator injection in req.body, req.query, and req.params.
 */
function sanitizeObject(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      obj[i] = sanitizeObject(obj[i]);
    }
    return obj;
  }

  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete obj[key];
      continue;
    }
    obj[key] = sanitizeObject(obj[key]);
  }
  return obj;
}

function sanitizeInput(req, _res, next) {
  if (req.body) sanitizeObject(req.body);
  if (req.query) sanitizeObject(req.query);
  if (req.params) sanitizeObject(req.params);
  next();
}

module.exports = { sanitizeInput, sanitizeObject };
