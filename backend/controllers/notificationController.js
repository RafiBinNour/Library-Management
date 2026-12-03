'use strict';

const Notification = require('../models/Notification');
const { syncOverdueTransactions } = require('../services/transactionService');

async function listNotifications(req, res, next) {
  try {
    await syncOverdueTransactions();
    const limit = Math.min(40, Math.max(1, parseInt(req.query.limit, 10) || 15));

    const [items, unreadCount] = await Promise.all([
      Notification.find().sort({ createdAt: -1 }).limit(limit),
      Notification.countDocuments({ isRead: false }),
    ]);

    res.json({
      success: true,
      data: { items, unreadCount },
    });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { $set: { isRead: true } });
    res.json({ success: true, message: 'Notification marked as read.' });
  } catch (err) {
    next(err);
  }
}

async function markAllRead(_req, res, next) {
  try {
    await Notification.updateMany({ isRead: false }, { $set: { isRead: true } });
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listNotifications,
  markRead,
  markAllRead,
};
