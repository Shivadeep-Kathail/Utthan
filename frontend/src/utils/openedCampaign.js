/**
 * The campaign whose card was opened last. Its page shows the title, text and
 * photo from this at once, and loads the rest. Only kept until a reload.
 */
let opened = null;

export const rememberOpened = (campaign) => { opened = campaign; };

/** Null when it was another one, or when the card didn't have the whole text. */
export const recallOpened = (slug) =>
  opened?.slug === slug && opened.description !== undefined ? opened : null;
