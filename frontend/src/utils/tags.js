/** The words a campaign can be found by, such as "school-books". */

export const MAX_TAGS = 5;
const MAX_LENGTH = 30;

/**
 * Write a tag the one way it is stored, so that "School Books" and
 * "#school_books" are the same tag. The backend does the same, see
 * backend/utils/tags.js.
 */
export const toTag = (text) =>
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
  tag.length >= 2 && tag.length <= MAX_LENGTH && /\p{L}/u.test(tag);

/** The tag in the page's address, or '' when there is none. */
export const readTag = (params) => {
  const tag = toTag(params.get('tag') ?? '');
  return isTag(tag) ? tag : '';
};

/** The tags together with those in a text, where commas separate them. */
export const withTyped = (tags, text) => [
  ...new Set([
    ...tags,
    ...text.split(',').filter((part) => part.trim()).map(toTag),
  ]),
];

/** What is wrong with these tags, or '' when nothing is. */
export const getTagsError = (tags) => {
  if (!tags.every(isTag)) {
    return `Each tag needs 2 to ${MAX_LENGTH} letters or numbers, with at least one letter.`;
  }
  return tags.length > MAX_TAGS ? `You can add at most ${MAX_TAGS} tags.` : '';
};
