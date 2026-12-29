const SUBJECT = 'Help with Utthan';

/**
 * Where people can ask for help, as { address, href } for a link that opens
 * their email app. Null when VITE_SUPPORT_EMAIL isn't an email address, so that
 * nobody gets a link that leads nowhere.
 */
export function getSupport() {
  const address = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
  if (!address?.includes('@')) return null;
  return { address, href: `mailto:${address}?subject=${encodeURIComponent(SUBJECT)}` };
}
