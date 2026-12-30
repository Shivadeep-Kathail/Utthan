const mongoose = require('mongoose');
const { UNITS } = require('../utils/units');

const goodsDonationSchema = new mongoose.Schema(
  {
    donor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'A donation must have a donor'],
    },
    campaign: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      required: [true, 'A donation must belong to a campaign'],
    },
    address: {
      type: String,
      required: [true, 'Collection address is required'],
      trim: true,
    },
    items: {
      type: [
        {
          item: {
            type: String,
            required: [true, 'Item name is required'],
            trim: true,
          },
          quantity: {
            type: Number,
            required: [true, 'Item quantity is required'],
            min: [1, 'Quantity must be at least 1'],
          },
          // The campaign's, see services/goodsPledges.js
          unit: {
            type: String,
            enum: UNITS,
          },
        },
      ],
      validate: {
        validator: (items) => items.length > 0,
        message: 'At least one item is required.',
      },
    },
    status: {
      type: String,
      // What they mean: services/goodsPledges.js
      enum: ['pledged', 'collected', 'released', 'cancelled'],
      default: 'pledged',
    },
    preferredCollectionDate: {
      type: Date,
      // Must be ahead when it is chosen (services/goodsPledges.js), but not
      // afterwards: goods are often collected on or after this date.
      required: [true, 'Preferred collection date is required'],
    },
    // When the organiser marked it as collected. Pledges that were collected
    // before this was saved get it from scripts/addCollectedDates.js.
    collectedAt: Date,
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

goodsDonationSchema.index({ campaign: 1, status: 1 });
goodsDonationSchema.index({ donor: 1 });

const GoodsDonation = mongoose.model('GoodsDonation', goodsDonationSchema);

module.exports = GoodsDonation;
