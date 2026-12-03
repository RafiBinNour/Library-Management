'use strict';

const { validationResult } = require('express-validator');

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const list = errors.array().map((e) => e.msg);
    return res.status(400).json({
      success: false,
      message: list[0],
      details: list,
    });
  }
  return next();
}

module.exports = { handleValidation };
