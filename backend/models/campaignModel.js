const mongoose = require('mongoose');
const { isEmail, isPhone } = require('../utils/contact');
const { findProblem } = require('../utils/eventTime');
const { isOurImage } = require('../utils/images');
const { ADDRESS, NAME, maxLength } = require('../utils/maxLength');
const { DRIVE, asksFor, listNeeds } = require('../utils/needs');
const { createSlug } = require('../utils/slug');
const { isTag, MAX_LENGTH, MAX_TAGS } = require('../utils/tags');
const { UNITS } = require('../utils/units');
const whenChanged = require('../utils/whenChanged');

const MAX_IMAGES = 8;

/**
 * Only images that were uploaded here. Older campaigns can also have some from
 * other websites. They keep those, also when their other photos change.
 */
const areAllowed = (campaign, images) => {
  const before = campaign.$locals.images ?? [];
  return images.every((one) => isOurImage(one) || before.includes(one));
};

const payoutDetailsSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: ['upi', 'bank'],
      required: [true, 'Payout method is required'],
    },
    upiId: { type: String, trim: true },
    accountHolderName: {
      type: String,
      trim: true,
      validate: maxLength('accountHolderName', 'The account holder name', NAME),
    },
    accountNumber: { type: String, trim: true },
    ifsc: { type: String, trim: true, uppercase: true },
  },
  { _id: false },
);

const moderationEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'approve',
        'reject',
        'flag',
        'reinstate',
        'close',
        'delete',
        'restore',
        'edit',
        'resubmit',
      ],
      required: true,
    },
    from: { type: String, required: true },
    to: { type: String, required: true },
    reason: { type: String, trim: true, maxlength: 500 },
    // The fields an edit changed. Never their contents: only admins may see
    // payout details, but moderators read the history too.
    changed: { type: [String], default: undefined },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const wholeNumber = (path, label) =>
  whenChanged(
    path,
    (value) => value == null || Number.isSafeInteger(value),
    `${label} must be a whole number.`,
  );

const hasUniqueNames = (items) => {
  const names = items.map(({ name }) => name?.toLowerCase());
  return new Set(names).size === names.length;
};

const campaignSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Please enter Campaign name.'],
      minlength: [10, 'Campaign title must be at least 10 characters'],
      maxlength: [100, 'Campaign title cannot exceed 100 characters'],
      trim: true,
    },
    slug: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'A Campaign must have a creator'],
      immutable: true,
    },
    description: {
      type: String,
      required: [true, 'A Campaign must have a description'],
      minlength: [50, 'Campaign description should be at least 50 chars'],
      maxlength: [1000, 'Campaign description cannot be more than 1000 chars'],
      trim: true,
    },
    type: {
      type: String,
      enum: ['fundraising', 'participation', 'goods-donation', DRIVE],
      default: 'fundraising',
    },
    amountNeeded: {
      type: Number,
      required: function () {
        return this.type === 'fundraising';
      },
      min: 1,
      validate: wholeNumber('amountNeeded', 'Amount needed'),
    },
    amountRaised: {
      type: Number,
      default: 0,
      min: 0,
      // May pass amountNeeded when two people pay at the same moment
    },
    participantGoal: {
      type: Number,
      required: function () {
        return this.type === 'participation';
      },
      min: 1,
      validate: wholeNumber('participantGoal', 'Participant goal'),
    },
    participantCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // When people come to help. Only campaigns that ask for people have it, and
    // older ones of them don't. See utils/eventTime.js for the rules. Where to
    // come is location.address
    eventStart: { type: Date },
    eventEnd: { type: Date },
    items: {
      type: [
        {
          _id: false,
          name: {
            type: String,
            required: true,
            trim: true,
            validate: maxLength('name', 'The name of an item', NAME),
          },
          needed: {
            type: Number,
            required: true,
            min: 1,
            validate: wholeNumber('needed', 'Item quantity'),
          },
          // What needed and received count. Older campaigns have none
          unit: {
            type: String,
            enum: {
              values: UNITS,
              message: `The unit of an item must be one of: ${UNITS.join(', ')}.`,
            },
          },
          // Only changed by collecting a pledge, see services/goodsPledges.js
          received: {
            type: Number,
            default: 0,
            min: 0,
          },
        },
      ],
      required: function () {
        return this.type === 'goods-donation';
      },
      validate: whenChanged(
        'items',
        hasUniqueNames,
        'Each item can be listed only once.',
      ),
    },
    // The participantGoal its creator was last told about, when it was reached
    announcedGoal: {
      type: Number,
      select: false,
    },
    // Raised by every new pledge, so that two at the same moment conflict and
    // can't both take the last items. The number itself means nothing.
    pledgeLock: {
      type: Number,
      select: false,
    },
    category: {
      type: String,
      enum: [
        'medical',
        'education',
        'social',
        'animal-welfare',
        'disaster-relief',
        'women-empowerment',
        'child-welfare',
        'environment',
        'community-development',
        'other',
      ],
      required: [true, 'A Campaign must belong to a category'],
    },
    // Written the way utils/tags.js does it
    tags: {
      type: [String],
      default: [],
      validate: [
        whenChanged(
          'tags',
          (tags) => tags.every(isTag),
          `Each tag needs 2 to ${MAX_LENGTH} letters or numbers, with at least one letter.`,
        ),
        whenChanged(
          'tags',
          (tags) => tags.length <= MAX_TAGS,
          `A campaign can have at most ${MAX_TAGS} tags.`,
        ),
      ],
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'closed', 'flagged', 'rejected'],
      default: 'pending',
    },
    coverImage: {
      type: String,
      required: [true, 'A Campaign should have a cover image'],
      validate: {
        validator(image) {
          return areAllowed(this, [image]);
        },
        message: 'The cover image must be an uploaded image.',
      },
    },
    images: {
      type: [String],
      default: [],
      validate: [
        {
          validator(images) {
            return areAllowed(this, images);
          },
          message: 'The gallery can only have uploaded images.',
        },
        whenChanged(
          'images',
          (images) => images.length <= MAX_IMAGES,
          `The gallery can have at most ${MAX_IMAGES} images.`,
        ),
      ],
    },
    location: {
      type: {
        type: String,
        default: 'Point',
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
        required: [true, 'A Campaign must have a location'],
        validate: {
          validator: (arr) =>
            Array.isArray(arr) &&
            arr.length === 2 &&
            arr[0] >= -180 &&
            arr[0] <= 180 &&
            arr[1] >= -90 &&
            arr[1] <= 90,
          message: 'Coordinates must be [longitude, latitude].',
        },
      },
      address: {
        type: String,
        required: [true, 'A Campaign must have an address'],
        validate: maxLength('location.address', 'The address', ADDRESS),
      },
      description: {
        type: String,
        validate: maxLength(
          'location.description',
          'The description of the location',
          ADDRESS,
        ),
      },
    },
    // Where it was at its first approval, as [longitude, latitude]. Only its
    // creator and admins get it, see services/campaignPlace.js
    originalLocation: {
      type: [Number],
      default: undefined,
      select: false,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // Who changed the campaign's state, when and why. Only moderators and
    // admins see it; creators get the latest reason through my-campaigns.
    moderationHistory: {
      type: [moderationEntrySchema],
      select: false,
    },
    payoutDetails: {
      type: payoutDetailsSchema,
      select: false,
      required: [
        function () {
          return asksFor(this, 'money');
        },
        'Payout details are required for campaigns that raise money',
      ],
    },
    // How visitors can reach its creator, written the way utils/contact.js does
    // it. Only people who are logged in get them, see getContact
    contactPhone: {
      type: String,
      select: false,
      validate: whenChanged(
        'contactPhone',
        (phone) => phone == null || isPhone(phone),
        'The contact phone must be an Indian mobile number with 10 digits, starting with 6 to 9.',
      ),
    },
    contactEmail: {
      type: String,
      select: false,
      validate: whenChanged(
        'contactEmail',
        (email) => email == null || isEmail(email),
        'Please enter a valid contact email.',
      ),
    },
  },
  {
    timestamps: true,
    versionKey: false,
    id: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);
campaignSchema.index({ location: '2dsphere' });
campaignSchema.index({ creator: 1 });
campaignSchema.index({ category: 1 });
campaignSchema.index({ tags: 1 });
campaignSchema.index({ status: 1 });
campaignSchema.index({ type: 1 });
campaignSchema.index({ createdAt: -1 });

// See areAllowed
campaignSchema.post('init', function () {
  this.$locals.images = [this.coverImage, ...(this.images ?? [])];
});

// The map index only accepts a location that says it is a point
campaignSchema.pre('validate', function () {
  if (this.isModified('location')) this.location.type = 'Point';
});

// Its goals can't be changed afterwards, so this only matters for a new one
campaignSchema.pre('validate', function () {
  if (!this.isNew || this.type !== DRIVE || listNeeds(this).length >= 2) return;
  this.invalidate(
    'type',
    'A community drive asks for at least two of these: money, goods and volunteers.',
  );
});

// Campaigns without a date were created before there was one. Dates that are
// saved aren't checked again, because they pass one day
campaignSchema.pre('validate', function () {
  if (this.isNew && !asksFor(this, 'people')) {
    this.eventStart = undefined;
    this.eventEnd = undefined;
  }
  if (!asksFor(this, 'people')) return;

  const isNewDate =
    this.isModified('eventStart') || this.isModified('eventEnd');
  if (!this.isNew && !isNewDate) return;
  const problem = findProblem(this);
  if (problem) this.invalidate(...problem);
});

campaignSchema.pre('validate', function () {
  // Bank details are only kept when there will be money to pay out
  if (this.isNew && !asksFor(this, 'money')) this.payoutDetails = undefined;

  // Skip if no payoutDetails or not fundraising
  if (!this.payoutDetails) return;

  const pd = this.payoutDetails;

  if (pd.method === 'upi') {
    if (!pd.upiId || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(pd.upiId)) {
      this.invalidate('payoutDetails.upiId', 'Invalid UPI ID format');
    }
    // Clear bank fields
    pd.accountHolderName = undefined;
    pd.accountNumber = undefined;
    pd.ifsc = undefined;
  } else if (pd.method === 'bank') {
    if (!pd.accountHolderName || !pd.accountHolderName.trim()) {
      this.invalidate(
        'payoutDetails.accountHolderName',
        'Account holder name is required for bank transfers',
      );
    }
    if (!pd.accountNumber || !/^\d{9,18}$/.test(pd.accountNumber)) {
      this.invalidate(
        'payoutDetails.accountNumber',
        'Account number must be 9-18 digits',
      );
    }
    if (!pd.ifsc || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(pd.ifsc.toUpperCase())) {
      this.invalidate('payoutDetails.ifsc', 'Invalid IFSC code format');
    }
    // Clear UPI field
    pd.upiId = undefined;
  }
});

campaignSchema.pre('save', async function () {
  if (!this.isNew) return;

  this.slug = await createSlug(this.title, (slug) =>
    this.constructor.exists({ slug }),
  );
});

campaignSchema.virtual('fundingProgress').get(function () {
  if (!asksFor(this, 'money')) return null;

  return (this.amountRaised / this.amountNeeded) * 100;
});

campaignSchema.virtual('participationProgress').get(function () {
  if (!asksFor(this, 'people')) return null;

  return (this.participantCount / this.participantGoal) * 100;
});

campaignSchema.virtual('goodsProgress').get(function () {
  // items is missing when a list asked for specific fields only
  if (!asksFor(this, 'goods') || !this.items?.length) return null;

  const needed = this.items.reduce((sum, item) => sum + item.needed, 0);
  const received = this.items.reduce((sum, item) => sum + item.received, 0);

  return (received / needed) * 100;
});

const Campaign = mongoose.model('Campaign', campaignSchema);
// Everyone can open these. The others only their creator, moderators and admins
Campaign.PUBLIC_STATUSES = ['active', 'closed'];
module.exports = Campaign;
