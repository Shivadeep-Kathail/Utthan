/** What a campaign's status and numbers mean, shared by all pages. */

import { getAmountRemaining } from '@/utils/donations';
import { canJoinAt } from '@/utils/eventTime';
import { formatCurrency } from '@/utils/format';
import { listNeeds, NEEDS } from '@/utils/needs';
import { withItem } from '@/utils/units';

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

const IS_COMPLETE = {
  money: (campaign) => getAmountRemaining(campaign) === 0,
  goods: ({ items }) => (items ?? []).every(isItemComplete),
  people: ({ participantCount, participantGoal }) =>
    participantGoal > 0 && (participantCount ?? 0) >= participantGoal,
};

/** Has everything arrived that it asks for of 'money', 'goods' or 'people'? */
export const isNeedComplete = (campaign, need) => IS_COMPLETE[need](campaign);

const IS_OPEN = {
  money: (campaign) => !isNeedComplete(campaign, 'money'),
  // Those that are all promised can't be pledged, although they haven't arrived
  goods: ({ items }) => (items ?? []).some((item) => getAvailable(item) > 0),
  people: (campaign) => !isNeedComplete(campaign, 'people') && canJoinAt(campaign),
};

/** Can somebody still give this? */
export const canStillGive = (campaign, need) =>
  campaign.status === 'active' && IS_OPEN[need](campaign);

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

/**
 * Everything a campaign asks for, with each item on its own: { key, need, item,
 * given, goal, isComplete, isOver }. In the order money, goods, people. It is
 * over when nobody can join the event any more.
 */
export const listParts = (campaign) =>
  listNeeds(campaign).flatMap((need) => {
    if (need === 'goods') {
      return (campaign.items ?? []).map((item) => ({
        key: `goods/${item.name}`,
        need,
        item,
        given: item.received ?? 0,
        goal: item.needed,
        isComplete: isItemComplete(item),
      }));
    }
    const { done, goal } = getProgress(campaign, need);
    return {
      key: need,
      need,
      given: done,
      goal,
      isComplete: isNeedComplete(campaign, need),
      isOver: need === 'people' && !canJoinAt(campaign),
    };
  });

const isPartOpen = ({ isComplete, isOver }) => !isComplete && !isOver;

/**
 * Does it still need something that somebody can give? Not when it is complete,
 * or only needs people for an event that nobody can join any more. One that
 * also needs money or goods is open until it has them.
 */
export const isStillOpen = (campaign) => listParts(campaign).some(isPartOpen);

const DESCRIPTIONS = {
  money: ({ given, goal }) => [formatCurrency(given), `of ${formatCurrency(goal)} raised`],
  goods: ({ given, goal, item }) => [given, `of ${withItem(goal, item.unit, item.name)} received`],
  people: ({ given, goal }) => [given, `of ${goal} joined`],
};

/**
 * How far one of these is, as [amount, rest]: ₹500 of ₹1,000 raised, 20 of
 * 50 kg of Rice received, 3 of 5 joined.
 */
export const describePart = (part) => DESCRIPTIONS[part.need](part);

/**
 * The one need that a card shows, and the `others` that are still open too. It
 * is the one furthest from its goal in percent, and of equal ones the first.
 * When none is open it is simply the first.
 *
 * `kept` is the key of the one that is shown already. It stays as long as it is
 * open, so a card that is live doesn't change its subject.
 */
export function pickNeed(campaign, kept) {
  const parts = listParts(campaign);
  // Sorting keeps the order of equal ones
  const open = parts
    .filter(isPartOpen)
    .sort((a, b) => toPercentage(a.given, a.goal) - toPercentage(b.given, b.goal));
  const shown = open.find(({ key }) => key === kept) ?? open[0] ?? parts[0];
  const others = open
    .filter((part) => part !== shown)
    .sort((a, b) => NEEDS.indexOf(a.need) - NEEDS.indexOf(b.need));
  return { shown, others };
}

const getFurthest = (campaign) =>
  Math.max(...listNeeds(campaign).map((need) => getProgress(campaign, need).percentage));

/**
 * The campaign that is furthest along and still open. Only when none is open it
 * is simply the one furthest along, and null for an empty list. Of equal ones,
 * the first.
 */
export function pickFurthest(campaigns) {
  const open = campaigns.filter(isStillOpen);
  return (open.length > 0 ? open : campaigns).reduce(
    (best, campaign) =>
      (best === null || getFurthest(campaign) > getFurthest(best) ? campaign : best),
    null,
  );
}

/**
 * Of a list with the newest first, the newest campaign that is still open and
 * has some progress: something has arrived for one of its needs. Without any
 * progress it is the newest that is open. Only when none is open it is simply
 * the newest, and null for an empty list.
 */
export function pickUnderway(campaigns) {
  const open = campaigns.filter(isStillOpen);
  const hasProgress = (campaign) => listParts(campaign).some(({ given }) => given > 0);
  return open.find(hasProgress) ?? open[0] ?? campaigns[0] ?? null;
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
