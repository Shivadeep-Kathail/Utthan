/** What somebody can give, as it is kept on the page. */

// The server has the same numbers
export const MAX_ITEMS = 8;
const MAX_QUANTITY = 1_000_000;

const MIN_LENGTH = 3;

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
      .map(({ wanted, quantity, unit }) => {
        const number = Number(quantity);
        const isUsable = Number.isInteger(number) && number >= 1 && number <= MAX_QUANTITY;
        return { wanted, unit, quantity: isUsable ? number : null };
      }),
    money: Boolean(money),
    time,
  };
}

export const isEmpty = ({ items, money, time }) => items.length === 0 && !money && !time;
