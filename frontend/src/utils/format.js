/** How amounts, dates and labels are written everywhere on the site. */

/** 100000 → ₹1,00,000 */
export function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** 100000 → 1,00,000 */
export function formatNumber(value) {
  return new Intl.NumberFormat('en-IN').format(value);
}

/** 12 Dec 2026 */
export function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

/** 12 Dec 2026, 5:30 pm */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

/** A category or type as text: 'animal-welfare' → 'Animal Welfare' */
export function formatLabel(value) {
  if (!value) return '';
  return value
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
