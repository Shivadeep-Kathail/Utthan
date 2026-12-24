/**
 * What a campaign asks for: money, goods or people. Everything that depends on
 * it asks here, and not for the type. The server has the same rule, see
 * backend/utils/needs.js.
 *
 * Three types ask for one of them. A community drive asks for two or three,
 * and its goals say which ones.
 */

export const DRIVE = 'community-drive';

/** In the order in which they are shown. */
export const NEEDS = ['money', 'goods', 'people'];

const TYPES = {
  money: 'fundraising',
  goods: 'goods-donation',
  people: 'participation',
};

const IS_ASKED = {
  money: ({ amountNeeded }) => amountNeeded != null,
  goods: ({ items }) => items?.length > 0,
  people: ({ participantGoal }) => participantGoal != null,
};

/** Does this campaign ask for 'money', 'goods' or 'people'? */
export const asksFor = (campaign, need) =>
  campaign.type === TYPES[need] ||
  (campaign.type === DRIVE && IS_ASKED[need](campaign));

/** ['money', 'people'] */
export const listNeeds = (campaign) => NEEDS.filter((need) => asksFor(campaign, need));

/** What a new campaign of this type asks for. A drive asks for `chosen`. */
export const getNeedsOfType = (type, chosen = []) =>
  NEEDS.filter((need) => (type === DRIVE ? chosen.includes(need) : TYPES[need] === type));

const NAMES = { money: 'money', goods: 'goods', people: 'volunteers' };

/** money, goods and volunteers */
export const describeNeeds = (needs) =>
  new Intl.ListFormat('en-GB').format(needs.map((need) => NAMES[need]));
