/**
 * How visitors can reach the organiser of a campaign. Both are optional, and
 * only for this: the phone number and email of the account are never used.
 */
const validator = require('validator');
const AppError = require('./appError');

/** "+91 98765-43210" and "098765 43210" are both stored as 9876543210. */
const readPhone = (text) =>
  text
    // Copied from a phone, a number can have characters that nobody sees
    .replace(/[\s\p{Pd}\p{Cf}]/gu, '')
    .replace(/^(\+91|0)(?=\d{10}$)/, '');

const READ = {
  contactPhone: readPhone,
  contactEmail: (text) => text.trim().toLowerCase(),
};
const FIELDS = Object.keys(READ);

/**
 * Change the contact details in `fields` to how they are stored. Empty ones
 * become undefined, which removes them.
 */
const readContact = (fields) => {
  for (const field of FIELDS) {
    if (!Object.hasOwn(fields, field)) continue;
    const value = fields[field] ?? '';
    if (typeof value !== 'string') throw new AppError(`Invalid ${field}.`, 400);
    fields[field] = READ[field](value) || undefined;
  }
};

const isPhone = (text) => /^[6-9]\d{9}$/.test(text);

const MAX_EMAIL = 254; // no longer one can receive emails
const isEmail = (text) => text.length <= MAX_EMAIL && validator.isEmail(text);

module.exports = { FIELDS, readContact, isPhone, isEmail };
