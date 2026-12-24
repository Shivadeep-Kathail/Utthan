/** The readable last part of a campaign's address, made from its title. */
const crypto = require('crypto');
const slugify = require('slugify');

// Addresses under /api/campaign that belong to something else
const RESERVED = ['my-campaigns', 'my-participations', 'nearby', 'tags'];

const toSlug = (text) => slugify(text, { lower: true, strict: true });

/**
 * Titles in Hindi and most other scripts leave nothing, or only a number.
 * Symbols don't count: slugify turns "&" into "and".
 */
const isReadable = (title) =>
  /[a-z]{2}/.test(toSlug(title.replace(/[^\p{L}\p{N}]/gu, ' ')));

exports.isReserved = (slug) => RESERVED.includes(slug);

/**
 * Make an address that is still free. `isTaken` says whether a campaign
 * already uses one.
 *
 *   "Books for Rampur"         books-for-rampur, then books-for-rampur-2, ...
 *   "गरीब बच्चों की मदद करें"      campaign-3f9a1c2b
 */
exports.createSlug = async (title, isTaken) => {
  const base = isReadable(title)
    ? toSlug(title)
    : `campaign-${crypto.randomBytes(4).toString('hex')}`;

  let slug = base;
  for (let n = 2; RESERVED.includes(slug) || (await isTaken(slug)); n++) {
    slug = `${base}-${n}`;
  }
  return slug;
};
