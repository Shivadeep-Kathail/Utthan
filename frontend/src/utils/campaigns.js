/** What a campaign's status and numbers mean, shared by all pages. */

import { getAmountRemaining } from '@/utils/donations';
import { listNeeds } from '@/utils/needs';

/** Each status with its label, and the tone of its <StatusTag>. */
export const CAMPAIGN_STATUS = {
  pending: {
    label: 'Pending',
    tone: 'warning',
  },
  active: {
    label: 'Active',
    tone: 'success',
  },
  flagged: {
    label: 'Flagged',
    tone: 'error',
  },
  rejected: {
    label: 'Rejected',
    tone: 'error',
  },
  closed: {
    label: 'Closed',
    tone: 'neutral',
  },
  // Only in the list of campaigns somebody joined
  deleted: { label: 'Removed', tone: 'neutral' },
};

/** How many of an item can still be pledged. Open pledges are set aside. */
export function getAvailable(item) {
  const available = item.needed - (item.received ?? 0) - (item.pledged ?? 0);
  return Math.max(Math.floor(available), 0);
}

/** Has the campaign received all it needs of this item? */
export const isItemComplete = (item) => (item.received ?? 0) >= item.needed;

/** The items that are still needed, the one furthest from its goal first. */
export const listNeededItems = (items) =>
  items
    .filter((item) => !isItemComplete(item))
    .sort((a, b) => (a.received ?? 0) / a.needed - (b.received ?? 0) / b.needed);

const IS_COMPLETE = {
  money: (campaign) => getAmountRemaining(campaign) === 0,
  goods: ({ items }) => (items ?? []).every(isItemComplete),
  people: ({ participantCount, participantGoal }) =>
    participantGoal > 0 && (participantCount ?? 0) >= participantGoal,
};

/** Has everything arrived that it asks for of 'money', 'goods' or 'people'? */
export const isNeedComplete = (campaign, need) => IS_COMPLETE[need](campaign);

/**
 * Can somebody still give this? Goods that are all promised can't be pledged,
 * although they haven't arrived yet.
 */
export const canStillGive = (campaign, need) =>
  campaign.status === 'active' &&
  (need === 'goods'
    ? (campaign.items ?? []).some((item) => getAvailable(item) > 0)
    : !isNeedComplete(campaign, need));

/** A percentage between 0 and 100, also when the goal is missing. */
export function toPercentage(part, whole) {
  const percentage = whole > 0 ? (part / whole) * 100 : 0;
  return Number.isFinite(percentage)
    ? Math.min(Math.max(percentage, 0), 100)
    : 0;
}

/** "5% of the goal". A small gift is never "0%", and only all of it is 100. */
export function describeShare(amount, goal) {
  const percentage = Math.round(toPercentage(amount, goal));
  if (percentage < 1) return 'less than 1% of the goal';
  return `${amount < goal ? Math.min(percentage, 99) : 100}% of the goal`;
}

/** A percentage as people read it: a whole number, and 100 only at the goal. */
export const roundPercentage = (percentage) =>
  percentage < 100 ? Math.min(Math.round(percentage), 99) : 100;

const sum = (items, key) =>
  (items ?? []).reduce((total, item) => total + (item[key] ?? 0), 0);

/**
 * How far a campaign is with 'money', 'goods' or 'people': { done, goal,
 * percentage }. Worked out here and not read from the server's answer, so it
 * moves at once when somebody joins.
 */
export function getProgress(campaign, need = listNeeds(campaign)[0]) {
  const [done, goal] = {
    money: [campaign.amountRaised, campaign.amountNeeded],
    people: [campaign.participantCount, campaign.participantGoal],
    goods: [sum(campaign.items, 'received'), sum(campaign.items, 'needed')],
  }[need] ?? [0, 0];

  return {
    done: done ?? 0,
    goal: goal ?? 0,
    percentage: toPercentage(done ?? 0, goal ?? 0),
  };
}

const getFurthest = (campaign) =>
  Math.max(...listNeeds(campaign).map((need) => getProgress(campaign, need).percentage));

/**
 * The campaign that is furthest along and still needs something, or null
 * without any. Of equal ones, the first.
 */
export function pickFurthest(campaigns) {
  const open = campaigns.filter((campaign) =>
    listNeeds(campaign).some((need) => !isNeedComplete(campaign, need)));
  return (open.length > 0 ? open : campaigns).reduce(
    (best, campaign) =>
      (best === null || getFurthest(campaign) > getFurthest(best) ? campaign : best),
    null,
  );
}

/** The campaign with newer totals, as they come over the live connection. */
export function withProgress(campaign, { items, ...totals }) {
  const updated = { ...campaign, ...totals };
  if (items && campaign.items) {
    updated.items = campaign.items.map((item) => ({
      ...item,
      ...items.find(({ name }) => name === item.name),
    }));
  }
  return updated;
}
