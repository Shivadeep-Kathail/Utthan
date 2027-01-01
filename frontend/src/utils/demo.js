/**
 * Whether this is a public demo, which says on every page that nothing on it is
 * real. Decided when the website is built, with VITE_DEMO_NOTE=true.
 */
export const isDemo = import.meta.env.VITE_DEMO_NOTE === 'true';

/** Only on a demo: at the payout fields, and on the privacy page. */
export const BANK_NOTE = "Please don't enter real bank details. Made-up ones work too.";
