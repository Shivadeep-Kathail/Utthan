import { scriptLoader } from '@/lib/scriptLoader';

/**
 * Razorpay's checkout window, loaded only when someone is about to donate.
 * Razorpay requires its script to come from its own server.
 *
 * @returns {Promise<Function>} the Razorpay constructor
 */
export const loadRazorpay = scriptLoader(
  'https://checkout.razorpay.com/v1/checkout.js',
  () => window.Razorpay,
  'The payment window could not be loaded. Check your connection, or turn off your ad blocker for this site, and try again.',
);
