/**
 * Whether this is a public demo, which says on every page that nothing on it is
 * real. Decided when the website is built, with VITE_DEMO_NOTE=true.
 */
export const isDemo = import.meta.env.VITE_DEMO_NOTE === 'true';
