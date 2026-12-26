/** What somebody can give, as it is kept on the page. */

// The server has the same numbers
export const MAX_ITEMS = 8;
const MAX_QUANTITY = 1_000_000;

/** Can this number be right? What is typed into a field is text. */
export const isQuantity = (value) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= MAX_QUANTITY;
};

const MIN_LENGTH = 3;
export const MAX_TEXT = 300;

/** What is wrong with the sentence, or '' when it can be read. */
export const getTextError = (text) =>
  (text.trim().length < MIN_LENGTH ? 'Write what you have first, such as "10 blankets".' : '');

export const EMPTY_OFFER = { items: [], money: null, time: false };

let lastId = 0;
/** Two items can have the same words, so each gets a number of its own. */
const withId = (item) => {
  lastId += 1;
  // What is typed into a field is text
  return { ...item, id: lastId, quantity: item.quantity === null ? '' : String(item.quantity) };
};

/** The answer of readOffer, ready to be changed in a form. */
export const toOffer = (answer) => ({ ...answer, items: answer.items.map(withId) });

/** With one more thing from the list of what campaigns need. */
export const withItem = (offer, { name, units }) => ({
  ...offer,
  items: [...offer.items, withId({ words: name, quantity: null, unit: units[0], wanted: [name] })],
});

/** What findMatches needs. A quantity that can't be right is left out. */
export function toRequest({ items, money, time }) {
  return {
    items: items
      .filter(({ wanted }) => wanted.length > 0)
      .map(({ wanted, quantity, unit }) => (
        { wanted, unit, quantity: isQuantity(quantity) ? Number(quantity) : null }
      )),
    money: Boolean(money),
    time,
  };
}

export const isEmpty = ({ items, money, time }) => items.length === 0 && !money && !time;

/** What campaigns within this distance need. The server lists more than that. */
export const listNeedsNear = ({ wanted }, radius) =>
  wanted.filter(({ distance }) => distance <= Number(radius));

/** Is this item one of those `needs`, from listNeedsNear? */
export const isNeeded = ({ wanted }, needs) =>
  wanted.some((name) => needs.some((need) => need.name.toLowerCase() === name.toLowerCase()));

/** How many campaigns findMatches lists. Each is there once. */
export const countMatches = ({ goods, fundraisers, events }) =>
  goods.length + fundraisers.length + events.length;

const LETTER = '[\\p{L}\\p{M}\\p{N}]';

/** To look for words as they are. A line can end between two of them. */
const toPattern = (words) =>
  words.trim().split(/\s+/)
    .map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
    .join('\\s+');

/**
 * Where the words of the items are in the text: [{ id, start, end }], in the
 * order of the text. Items that were added from the list, or whose words have
 * been changed since, may not be in it.
 *
 * The longest are looked for first, so that "rice" isn't found in "rice bags".
 * And as whole words if possible: "bat" is not in "battery".
 */
export function findWords(text, items) {
  const found = [];
  const isFree = (start, end) =>
    found.every((other) => end <= other.start || start >= other.end);

  for (const { id, words } of items.toSorted((a, b) => b.words.length - a.words.length)) {
    const pattern = toPattern(words);
    for (const one of [`(?<!${LETTER})${pattern}(?!${LETTER})`, pattern]) {
      const match = [...text.matchAll(new RegExp(one, 'giu'))]
        .find(({ 0: { length }, index }) => isFree(index, index + length));
      if (match) {
        found.push({ id, start: match.index, end: match.index + match[0].length });
        break;
      }
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

const SEPARATOR = ', ';

/**
 * Words that a click has put into the text, and not the visitor. `added` is a
 * list of { words, start, glue }: where they are, and what was put before them.
 * That is how a second click takes out only these, also when the same words
 * are there twice.
 *
 * With `words` at the end of the text, as { text, added }.
 */
export function addWords({ text, added }, words) {
  const before = text.trimEnd();
  const glue = !before ? '' : before.endsWith(',') ? ' ' : SEPARATOR;
  return {
    text: before + glue + words,
    added: [...added, { words, glue, start: before.length + glue.length }],
  };
}

/** Without `words` that addWords has added, as { text, added }. */
export function takeWords({ text, added }, words) {
  const one = added.find((other) => other.words.toLowerCase() === words.toLowerCase());
  const glueStart = Math.max(one.start - one.glue.length, 0);
  const start = text.slice(glueStart, one.start) === one.glue ? glueStart : one.start;
  let end = one.start + one.words.length;
  // The next words are the first ones now
  if (!text.slice(0, start).trim() && text.startsWith(SEPARATOR, end)) end += SEPARATOR.length;
  const rest = text.slice(0, start) + text.slice(end);
  return {
    text: rest,
    added: moveAdded(added.filter((other) => other !== one), start, end, start),
  };
}

const isLetter = (character) => new RegExp(LETTER, 'u').test(character ?? '');

/** The text from `start` to `end` was replaced, and now ends at `newEnd`. */
const moveAdded = (added, start, end, newEnd) =>
  added.flatMap((one) => {
    if (one.start + one.words.length <= start) return [one];
    return one.start >= end ? [{ ...one, start: one.start + newEnd - end }] : [];
  });

/**
 * What is still there of `added` after somebody has changed the text
 * themselves. Words that they have changed are theirs now.
 */
export function keepAdded(added, before, after) {
  if (added.length === 0 || before === after) return added;
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  let same = 0;
  while (same < shortest - start && before.at(-1 - same) === after.at(-1 - same)) same += 1;

  return moveAdded(added, start, before.length - same, after.length - same)
    // "Rice" isn't in "Ricecooker"
    .filter((one) => !isLetter(after[one.start - 1]) && !isLetter(after[one.start + one.words.length]));
}
