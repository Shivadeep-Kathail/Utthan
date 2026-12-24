/** The words a campaign can be found by, such as "school-books". */
const AppError = require('./appError');

const MAX_TAGS = 5;
const MAX_LENGTH = 30;

/**
 * Write a tag the one way it is stored, so that "School Books", "#school_books"
 * and "school-books" are the same tag. The website does the same while somebody
 * types, see frontend/src/utils/tags.js.
 */
const toTag = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    // Quotes inside a word, and characters nobody can see
    .replace(/['’\u200b-\u200d\u2060\ufeff]/g, '')
    // Again, because letters and marks can be next to each other only now
    .normalize('NFKC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/** In any script, but not only a number. */
const isTag = (tag) =>
  tag.length >= 2 &&
  tag.length <= MAX_LENGTH &&
  /\p{L}/u.test(tag) &&
  toTag(tag) === tag;

const withoutRepeats = (tags) => [...new Set(tags)];

/** The tags in a request. The campaign model checks what they look like. */
const readTags = (value) => {
  if (
    !Array.isArray(value) ||
    !value.every((text) => typeof text === 'string')
  ) {
    throw new AppError('Tags must be a list of words.', 400);
  }
  return withoutRepeats(value.map(toTag));
};

module.exports = {
  MAX_TAGS,
  MAX_LENGTH,
  toTag,
  isTag,
  readTags,
  withoutRepeats,
};
