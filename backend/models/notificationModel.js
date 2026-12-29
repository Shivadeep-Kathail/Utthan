const mongoose = require('mongoose');

const DAYS_KEPT = 90;

/**
 * Something that happened, for one person. The texts are written once, by
 * services/notifications.js, and don't change when the campaign does.
 */
const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'A notification must be for someone.'],
    },
    type: {
      type: String,
      required: [true, 'A notification must have a type.'],
      enum: [
        'campaign-approved',
        'campaign-rejected',
        'campaign-flagged',
        'campaign-reinstated',
        'campaign-closed',
        'goal-reached',
        'donation-received',
        'donation-confirmed',
        'pledge-received',
        'pledge-changed',
        'pledge-cancelled',
        'pledge-collected',
        'pledge-released',
        'participant-joined',
        'joined-campaign-closed',
        'joined-campaign-changed',
      ],
    },
    title: {
      type: String,
      required: [true, 'A notification must have a title.'],
    },
    text: {
      type: String,
      required: [true, 'A notification must have a text.'],
    },
    // A page of the website. Missing when there is nothing to open
    link: {
      type: String,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });
// MongoDB deletes them by itself when they are this old
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: DAYS_KEPT * 24 * 60 * 60 },
);

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;
