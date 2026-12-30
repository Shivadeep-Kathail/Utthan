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

/** Rice, Soap and Blankets */
export const formatList = (words) => new Intl.ListFormat('en-GB').format(words);

/** Rice, Soap or Blankets */
export const formatChoice = (words) =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(words);

/** brake pads → Brake pads */
export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** 3.24 → 3.2 km away */
export function formatDistance(km) {
  if (km < 1) return 'Less than 1 km away';
  const digits = km < 10 ? 1 : 0;
  const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits });
  return `${number.format(km)} km away`;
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

/** 12 December 2026 */
export function formatLongDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(value));
}

/** 12 Dec, and 12 Dec 2025 when it isn't this year. For lists */
export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  const isThisYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    ...(!isThisYear && { year: 'numeric' }),
  }).format(date);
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
