/**
 * What a campaign asks for: money, goods or people. Everything that depends on
 * it asks here, and not for the type.
 *
 * Three types ask for one of them. A community drive asks for two or three,
 * and its goals say which ones.
 */
const DRIVE = 'community-drive';

const NEEDS = {
  money: {
    type: 'fundraising',
    isAsked: ({ amountNeeded }) => amountNeeded != null,
    filter: { amountNeeded: { $ne: null } },
  },
  goods: {
    type: 'goods-donation',
    isAsked: ({ items }) => items?.length > 0,
    filter: { 'items.0': { $exists: true } },
  },
  people: {
    type: 'participation',
    isAsked: ({ participantGoal }) => participantGoal != null,
    filter: { participantGoal: { $ne: null } },
  },
};

/** Does this campaign ask for 'money', 'goods' or 'people'? */
const asksFor = (campaign, need) =>
  campaign.type === NEEDS[need].type ||
  (campaign.type === DRIVE && NEEDS[need].isAsked(campaign));

/** ['money', 'people'] */
const listNeeds = (campaign) =>
  Object.keys(NEEDS).filter((need) => asksFor(campaign, need));

/** A database filter for all campaigns that ask for it. */
const whereAsksFor = (need) => ({
  $or: [{ type: NEEDS[need].type }, { type: DRIVE, ...NEEDS[need].filter }],
});

/**
 * A database filter for ?type=. Someone who looks for a place to give goods
 * wants to see the community drives that need them, too.
 */
const whereType = (type) => {
  const need = Object.keys(NEEDS).find((one) => NEEDS[one].type === type);
  return need ? whereAsksFor(need) : { type };
};

module.exports = { DRIVE, asksFor, listNeeds, whereAsksFor, whereType };
