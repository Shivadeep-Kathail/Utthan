/** What a campaign's status and numbers mean, shared by all pages. */

import { listNeeds } from '@/utils/needs';

/**
 * Each status with its label, its style on the dashboard (className) and its
 * badge on the admin pages (variant).
 */
export const CAMPAIGN_STATUS = {
  pending: {
    label: 'Pending',
    className: 'my-campaigns-status--pending',
    variant: 'warning',
  },
  active: {
    label: 'Active',
    className: 'my-campaigns-status--active',
    variant: 'success',
  },
  flagged: {
    label: 'Flagged',
    className: 'my-campaigns-status--flagged',
    variant: 'destructive',
  },
  rejected: {
    label: 'Rejected',
    className: 'my-campaigns-status--rejected',
    variant: 'destructive',
  },
  closed: {
    label: 'Closed',
    className: 'my-campaigns-status--closed',
    variant: 'secondary',
  },
  // Only in the list of campaigns somebody joined
  deleted: { label: 'Removed', className: 'my-campaigns-status--closed' },
};

/** How many of an item can still be pledged. Open pledges are set aside. */
export function getAvailable(item) {
  const available = item.needed - (item.received ?? 0) - (item.pledged ?? 0);
  return Math.max(Math.floor(available), 0);
}

/** A percentage between 0 and 100, also when the goal is missing. */
export function toPercentage(part, whole) {
  const percentage = whole > 0 ? (part / whole) * 100 : 0;
  return Number.isFinite(percentage)
    ? Math.min(Math.max(percentage, 0), 100)
    : 0;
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
