/** Helpers for showing donations, shared by donors and creators. */

import { addDays, format } from 'date-fns';
import { formatCurrency } from '@/utils/format';
import { describeItem } from '@/utils/units';

/**
 * Whole rupees a fundraising campaign can still receive. Rounded up like the
 * backend does, so older goals with a fraction can still be reached.
 */
export function getAmountRemaining(campaign) {
  const remaining = (campaign.amountNeeded ?? 0) - (campaign.amountRaised ?? 0);
  return Math.max(Math.ceil(remaining), 0);
}

/** What is wrong with a typed donation amount, or '' when it is fine. */
export function getAmountError(value, remaining) {
  const amount = Number(value);
  if (value === '' || !Number.isInteger(amount)) {
    return 'Please enter whole rupees.';
  }
  if (amount < 1) return 'The smallest donation is ₹1.';
  if (remaining === 0) return 'This campaign has reached its goal.';
  if (amount > remaining) {
    return `This campaign only needs ${formatCurrency(remaining)} more.`;
  }
  return '';
}

/** What a donor gave in all. Only payments that were confirmed count. */
export const getTotalGiven = (donations) =>
  donations
    .filter(({ status }) => status === 'captured')
    .reduce((total, { amount }) => total + amount, 0);

const MAX_POINTS = 3;
const SHOWN_LAST = 2;

/**
 * A donor's donations as points on a line, with the oldest first. Those that
 * were never paid are left out.
 *
 *   points   the donations that get their own point
 *   earlier  what was before them when there are too many: how many counted,
 *            their amount, and how many were refunded
 */
export function listGivenPoints(donations) {
  const paid = donations
    .filter(({ status }) => status === 'captured' || status === 'refunded')
    .map((donation) => [new Date(donation.paidAt ?? donation.createdAt), donation])
    .sort(([one], [other]) => one - other)
    .map(([, donation]) => donation);
  if (paid.length <= MAX_POINTS) return { points: paid };

  const before = paid.slice(0, -SHOWN_LAST);
  const refunds = before.filter(({ status }) => status === 'refunded').length;
  return {
    points: paid.slice(-SHOWN_LAST),
    earlier: { count: before.length - refunds, amount: getTotalGiven(before), refunds },
  };
}

const STATUS = {
  pending: { label: 'Pending', tone: 'warning' },
  created: { label: 'Not completed', tone: 'neutral' },
  captured: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'error' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

// How long a payment may still be under way after checkout was opened
const PENDING_MS = 30 * 60 * 1000;

/**
 * Label and tone for a donation. A donation starts as "created" when checkout
 * opens, and stays that way when the donor closes it without paying.
 */
export function getDonationStatus({ status, createdAt }) {
  const isRecent = Date.now() - new Date(createdAt).getTime() < PENDING_MS;
  if (status === 'created' && isRecent) return STATUS.pending;
  return STATUS[status] ?? STATUS.created;
}

/**
 * The tone of the amount in the donor's own list: what happened to the payment.
 * It is the one of the status, except when the payment was never completed. The
 * organiser's tag for that is neutral, but here the money didn't arrive.
 */
export function getAmountTone(donation) {
  const status = getDonationStatus(donation);
  return status === STATUS.created ? 'error' : status.tone;
}

/** A payment that was never made, and won't be any more. */
export const isNotCompleted = (donation) => getDonationStatus(donation) === STATUS.created;

/** A list of pledged items as text: 4 × Blankets, 2 kg Rice */
export const listItems = (items) => (items ?? []).map(describeItem).join(', ');

// The server has the same number
const MAX_DAYS_AHEAD = 90;

/**
 * The first and last day on which pledged goods can be collected, as a date
 * field needs them: 2026-12-31. In the time zone of the visitor.
 */
export function getCollectionDays() {
  const inDays = (days) => format(addDays(new Date(), days), 'yyyy-MM-dd');
  return { first: inDays(1), last: inDays(MAX_DAYS_AHEAD) };
}

/** Label and tone for each status of a goods pledge. */
export const PLEDGE_STATUS = {
  pledged: { label: 'Pledged', tone: 'neutral' },
  collected: { label: 'Collected', tone: 'success' },
  released: { label: 'Released', tone: 'error' },
  cancelled: { label: 'Cancelled', tone: 'error' },
};

/**
 * How a pledge ended, for the donor and for the organiser. Cancelling isn't
 * always done by the donor: it also happens when their account is deactivated.
 */
export const PLEDGE_ENDINGS = {
  collected: {
    donor: 'The organiser marked it as collected.',
    organiser: 'You marked it as collected.',
  },
  released: {
    donor: 'The organiser released it, so others can pledge these items.',
    organiser: 'You released it, so others can pledge these items.',
  },
  cancelled: {
    donor: 'It was cancelled, so others can pledge these items.',
    organiser: 'It was cancelled, so others can pledge these items.',
  },
};
