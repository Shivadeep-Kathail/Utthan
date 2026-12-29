/**
 * How visitors can reach the organiser of a campaign. The server reads and
 * checks both in the same way, see backend/utils/contact.js.
 */
export const CONTACT_FIELDS = ['contactPhone', 'contactEmail'];

/** "+91 98765-43210" and "098765 43210" both become 9876543210. */
export const readPhone = (text) =>
  text
    // Copied from a phone, a number can have characters that nobody sees
    .replace(/[\s\p{Pd}\p{Cf}]/gu, '')
    .replace(/^(\+91|0)(?=\d{10}$)/, '');

export const isPhone = (digits) => /^[6-9]\d{9}$/.test(digits);

/** 9876543210 → +91 98765 43210 */
export const formatPhone = (digits) => `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;

export const getPhoneLink = (digits) => `tel:+91${digits}`;

/**
 * Opens an email about a campaign. The address is encoded too: a "&" or "?" is
 * allowed in it, and would otherwise change the email.
 */
export const getEmailLink = (address, title) =>
  `mailto:${address.split('@').map(encodeURIComponent).join('@')}?subject=${encodeURIComponent(title)}`;
