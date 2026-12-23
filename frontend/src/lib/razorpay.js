/**
 * Razorpay's checkout window, loaded only when someone is about to donate.
 *
 * It can't be bundled: Razorpay requires its script to come from its own
 * server. Loading it on demand means a slow or blocked Razorpay can't hold up
 * the rest of the site.
 */
const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
const TIMEOUT_MS = 15000;

let loading = null;

/**
 * @returns {Promise<Function>} the Razorpay constructor. Rejects with a message
 *   for the donor when the script is blocked, too slow or broken. Calling it
 *   again then starts over.
 */
export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);

  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const finish = () => {
      clearTimeout(timer);
      if (window.Razorpay) {
        resolve(window.Razorpay);
        return;
      }
      script.remove();
      loading = null;
      reject(
        new Error(
          'The payment window could not be loaded. Check your connection, or turn off your ad blocker for this site, and try again.',
        ),
      );
    };
    const timer = setTimeout(finish, TIMEOUT_MS);
    script.src = SCRIPT_URL;
    script.onload = finish;
    script.onerror = finish;
    document.head.append(script);
  });
  return loading;
}
