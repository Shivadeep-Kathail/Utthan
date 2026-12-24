const mongoose = require('mongoose');

const DAYS_KEPT = 2;

/** How often somebody used the AI on one day. Never what they asked. */
const aiUseSchema = new mongoose.Schema(
  {
    // null for all visitors together who aren't logged in
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    // When that day started in India
    day: {
      type: Date,
      required: true,
    },
    count: {
      type: Number,
      default: 0,
    },
  },
  { versionKey: false },
);

aiUseSchema.index({ user: 1, day: 1 }, { unique: true });
// MongoDB deletes them by itself when they are this old
aiUseSchema.index({ day: 1 }, { expireAfterSeconds: DAYS_KEPT * 24 * 60 * 60 });

const AiUse = mongoose.model('AiUse', aiUseSchema);

module.exports = AiUse;
