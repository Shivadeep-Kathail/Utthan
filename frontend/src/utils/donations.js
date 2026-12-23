/** Helpers for showing donations, shared by donors and creators. */

/** Format a number of rupees, e.g. ₹1,00,000. */
export function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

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
