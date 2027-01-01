const mongoose = require('mongoose');
const validator = require('validator');
const bcrypt = require('bcryptjs');
const { isOurImage } = require('../utils/images');
const { NAME, maxLength } = require('../utils/maxLength');
const whenChanged = require('../utils/whenChanged');

const ROLES = ['user', 'moderator', 'admin'];

// Never part of a response, however the user was loaded
const PRIVATE_FIELDS = [
  'password',
  'passwordConfirm',
  'passwordChangedAt',
  'passwordResetToken',
  'passwordResetTokenExpiry',
  'passwordResetEmails',
  'googleId',
  'isGoogleMailbox',
  'adminLock',
  'campaignLock',
];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please enter your name.'],
      trim: true,
      validate: maxLength('name', 'Your name', NAME),
    },
    email: {
      type: String,
      unique: true,
      required: [true, 'Please enter your email address.'],
      validate: [validator.isEmail, 'Please provide a valid email address'],
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [
        function () {
          return !this.googleId;
        },
        'Please enter your password',
      ],
      minlength: [8, 'Minimum length of password is 8'],
      // bcrypt ignores everything after 72 bytes, so any ending would do
      validate: whenChanged(
        'password',
        (password) => !bcrypt.truncates(password),
        'This password is too long. Use at most 72 letters, or 24 in Hindi.',
      ),
      select: false,
    },
    passwordConfirm: {
      type: String,
      required: [
        function () {
          return this.isNew ? !this.googleId : this.isModified('password');
        },
        'Please confirm your password',
      ],
      minlength: [8, 'Minimum length of password is 8'],
      validate: {
        validator: function (el) {
          return el === this.password;
        },
        message: 'Both passwords must be same',
      },
    },
    role: {
      type: String,
      enum: ROLES,
      default: 'user',
    },
    phone: {
      type: Number,
      validate: {
        validator: function (el) {
          return /^\d{10}$/.test(String(el));
        },
        message: 'Invalid mobile number',
      },
    },
    image: {
      type: String,
      validate: whenChanged(
        'image',
        (value) => !value || isOurImage(value),
        'The profile picture must be an uploaded image.',
      ),
    },
    passwordChangedAt: {
      type: Date,
      select: false,
    },
    passwordResetToken: {
      type: String,
      select: false,
    },
    passwordResetTokenExpiry: {
      type: Date,
      select: false,
    },
    // When the last ones were sent, the newest first (see
    // services/passwordReset.js)
    passwordResetEmails: {
      type: [Date],
      default: undefined,
      select: false,
    },
    // Google's own number for this person, once they have logged in with Google
    // (see services/googleLogin.js)
    googleId: {
      type: String,
      unique: true,
      sparse: true, // most accounts don't have one
      select: false,
    },
    // Does Google run the mailbox of this address itself?
    isGoogleMailbox: {
      type: Boolean,
      select: false,
    },
    // Has no password yet. Missing for everyone else
    googleOnly: {
      type: Boolean,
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
    // When it was deleted for good. Only an empty record is left since then,
    // see services/personalData.js. Missing for everyone else
    erasedAt: {
      type: Date,
    },
    // Counted up to make role changes wait for each other. It has no meaning
    // of its own (see services/userLifecycle.js).
    adminLock: {
      type: Number,
      select: false,
    },
    // The same, to make deactivating a user wait for approving one of their
    // campaigns, or for their pledging or joining (see
    // services/campaignLifecycle.js and services/promises.js).
    campaignLock: {
      type: Number,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (doc, result) => {
        PRIVATE_FIELDS.forEach((field) => delete result[field]);
        return result;
      },
    },
  },
);

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  this.password = await bcrypt.hash(this.password, 12);
  this.passwordConfirm = undefined;
  this.googleOnly = undefined;
});

userSchema.pre('save', async function () {
  if (!this.isModified('password') || this.isNew) return;

  this.passwordChangedAt = Date.now();
});

/**
 * Until December 2026 the app changed some characters in every request before
 * using it, also in passwords. This is how such a password was stored.
 */
const asStoredBefore = (password) =>
  password
    // eslint-disable-next-line no-control-regex -- these were removed too
    .replace(/[$\u0000-\u001f\u007f-\u009f]/g, '')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

userSchema.methods.correctPassword = async function (candidate, hash) {
  if (!hash) return false; // they only log in with Google

  if (await bcrypt.compare(candidate, hash)) return true;

  // Older accounts must still be able to log in
  const old = asStoredBefore(candidate);
  return old !== candidate && old !== '' && bcrypt.compare(old, hash);
};

/**
 * Was the password changed after this login token was issued? The time in the
 * token is in seconds, with decimals, so logins just before a change count.
 */
userSchema.methods.changedPasswordAfter = function (issuedAt) {
  if (!this.passwordChangedAt) return false;
  return Math.round(issuedAt * 1000) < this.passwordChangedAt.getTime();
};

const User = mongoose.model('User', userSchema);
User.ROLES = ROLES;
// $ne, because the oldest accounts don't have the field at all
User.ACTIVE = { isDeleted: { $ne: true } };
User.NOT_ERASED = { erasedAt: null }; // null also finds a missing field
module.exports = User;
