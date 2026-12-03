'use strict';

const ActivityLog = require('../models/ActivityLog');
const Notification = require('../models/Notification');

/**
 * Records an activity entry and optionally creates an owner notification.
 */
async function recordActivity({
  type,
  title,
  description = '',
  entityType = 'Book',
  entityId = null,
  notify = null,
}) {
  try {
    await ActivityLog.create({
      type,
      title,
      description,
      entityType,
      entityId,
    });

    if (notify) {
      await Notification.create({
        type: notify.type || 'system',
        title: notify.title || title,
        message: notify.message || description || title,
        link: notify.link || '/',
        relatedId: entityId ? entityId.toString() : '',
      });
    }
  } catch (err) {
    // Logging should not crash primary business operations
    console.error('[ActivityService] Failed to log activity:', err.message);
  }
}

module.exports = { recordActivity };
