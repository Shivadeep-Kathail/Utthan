/** What people near a place ask for, before anybody has offered anything. */

import { LARGEST_RADIUS } from '@/utils/radius';

const MAX_GOODS = 6;

/** What a row says, and the words that it adds to the text of the visitor. */
const TIME = { label: 'A few hours of your time', words: 'A few hours of my time' };
const MONEY = { label: 'Money, any amount', words: 'Money, any amount' };

/**
 * What findMatches is asked for the list, together with the place. No goods
 * are offered, because its answer always lists which are `wanted`. It says who
 * needs money and time only when both are offered.
 */
export const LIST_REQUEST = {
  items: [], money: true, time: true, radius: Number(LARGEST_RADIUS),
};

/**
 * The answer to LIST_REQUEST as { goods, others }, both [{ label, words }]. The
 * goods are a few, the nearest first, which is their order in the answer.
 */
export function listAsked({ wanted, fundraisers, events }) {
  // A drive that needs both is only among the fundraisers
  const isTimeAsked = events.length > 0
    || fundraisers.some(({ alsoTakes }) => alsoTakes?.includes('people'));

  return {
    goods: wanted.slice(0, MAX_GOODS).map(({ name }) => ({ label: name, words: name })),
    others: [...(isTimeAsked ? [TIME] : []), ...(fundraisers.length > 0 ? [MONEY] : [])],
  };
}

/** "Lucknow" of "Lucknow, Uttar Pradesh", and "you" for where the browser says. */
export const nameTown = ({ city }) => city?.split(',')[0] ?? 'you';
