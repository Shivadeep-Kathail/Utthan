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

const STATUS = {
  pending: { label: 'Pending', className: 'donations-status--pending' },
  created: { label: 'Not completed', className: 'donations-status--cancelled' },
  captured: { label: 'Captured', className: 'donations-status--captured' },
  failed: { label: 'Failed', className: 'donations-status--failed' },
  refunded: { label: 'Refunded', className: 'donations-status--refunded' },
};

// How long a payment may still be under way after checkout was opened
const PENDING_MS = 30 * 60 * 1000;

/**
 * Label and style for a donation. A donation starts as "created" when checkout
 * opens, and stays that way when the donor closes it without paying.
 */
export function getDonationStatus({ status, createdAt }) {
  const isRecent = Date.now() - new Date(createdAt).getTime() < PENDING_MS;
  if (status === 'created' && isRecent) return STATUS.pending;
  return STATUS[status] ?? STATUS.created;
}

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

/** Label and style for each status of a goods pledge. */
export const PLEDGE_STATUS = {
  pledged: { label: 'Pledged', className: 'donations-status--pledged' },
  collected: { label: 'Collected', className: 'donations-status--collected' },
  released: { label: 'Released', className: 'donations-status--cancelled' },
  cancelled: { label: 'Cancelled', className: 'donations-status--cancelled' },
};
