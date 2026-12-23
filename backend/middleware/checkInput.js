const AppError = require('../utils/appError');

/** Does `test(key, value)` hold for anything inside this value? */
const contains = (value, test) =>
  value !== null &&
  typeof value === 'object' &&
  Object.entries(value).some(
    ([key, inner]) => test(key, inner) || contains(inner, test),
  );

const isOperator = (key) => key.startsWith('$') || key === '__proto__';
const isList = (key, value) => Array.isArray(value);
// Can't be typed, and the database can't search for it
const hasNullCharacter = (key, value) =>
  key.includes('\0') || (typeof value === 'string' && value.includes('\0'));

/**
 * Refuse requests that the website never sends and that could confuse the
 * code behind it. Nothing is rewritten: text is stored exactly as it was
 * typed. React escapes text when it shows it, so "<" is safe to store.
 */
module.exports = (req, res, next) => {
  if (Array.isArray(req.body)) {
    return next(
      new AppError('The request must be an object, not a list.', 400),
    );
  }

  // { "email": { "$gt": "" } } would match every email address
  if ([req.body, req.query].some((input) => contains(input, isOperator))) {
    return next(
      new AppError('Names in a request cannot start with "$" or "__".', 400),
    );
  }

  if (
    [req.body, req.query].some((input) => contains(input, hasNullCharacter))
  ) {
    return next(
      new AppError('The request has a character that cannot be used.', 400),
    );
  }

  // ?type=a&type=b arrives as a list where the code expects text
  const repeated = Object.keys(req.query).find((key) =>
    contains({ [key]: req.query[key] }, isList),
  );
  if (repeated !== undefined) {
    return next(new AppError(`"${repeated}" can only be sent once.`, 400));
  }

  next();
};
