const Notification = require('../models/notificationModel');
const ApiFeatures = require('../utils/apiFeatures');
const AppError = require('../utils/appError');
const live = require('../services/live');

const FIELDS = ['type', 'title', 'text', 'link', 'readAt', 'createdAt'];

/*
 * Every query here is limited to the logged-in user, whatever their role.
 * Every answer has the number of unread ones, for the bell.
 */
const countUnread = (req) =>
  Notification.countDocuments({ recipient: req.user.id, readAt: null });

exports.getMyNotifications = async (req, res) => {
  const { rows, paging } = await new ApiFeatures(
    Notification.find({ recipient: req.user.id }),
    req.query,
    { fields: FIELDS },
  ).run();

  res.status(200).json({
    status: 'success',
    ...paging,
    data: {
      notifications: rows,
      unread: await countUnread(req),
    },
  });
};

exports.getUnreadCount = async (req, res) => {
  res.status(200).json({
    status: 'success',
    data: {
      unread: await countUnread(req),
    },
  });
};

exports.markAsRead = async (req, res, next) => {
  const mine = { _id: req.params.id, recipient: req.user.id };
  // Marking it again keeps the time it was first read
  await Notification.updateOne(
    { ...mine, readAt: null },
    { readAt: new Date() },
  );
  const notification = await Notification.findOne(mine).select(FIELDS);
  if (!notification) {
    return next(new AppError('Notification not found.', 404));
  }
  live.notificationsChanged(req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      notification,
      unread: await countUnread(req),
    },
  });
};

exports.markAllAsRead = async (req, res) => {
  await Notification.updateMany(
    { recipient: req.user.id, readAt: null },
    { readAt: new Date() },
  );
  live.notificationsChanged(req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      unread: await countUnread(req),
    },
  });
};
