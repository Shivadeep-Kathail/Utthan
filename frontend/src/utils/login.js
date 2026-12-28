/**
 * Why somebody is on the login or signup page. Whoever sends them there passes
 * it on in the state of the address, next to `from`, the page to go back to.
 */

import { formatList } from '@/utils/format';
import { describeItem } from '@/utils/units';

/** For navigate('/login', ...), when somebody wants to give to a campaign. */
export const toLogin = ({ slug, title }, reason, from) => ({
  state: { from, reason, campaign: { slug, title } },
});

/** pledge 2 × Blankets and 5 kg Rice, or pledge 3 items: it is for a heading */
export const describePledge = (rows) => {
  if (rows.length > 2) return `pledge ${rows.length} items`;
  return `pledge ${formatList(rows.map(describeItem))}`;
};

/** For the pages that ask for a login themselves, see ProtectedRoute. */
const PAGES = [
  [/^\/create-campaign$/, 'start a campaign'],
  [/^\/campaigns\/[^/]+\/edit$/, 'edit your campaign'],
  [/^\/dashboard$/, 'see your dashboard'],
  [/^\/profile$/, 'see your profile'],
];

/** What comes after "Log in to", or undefined when there is no reason. */
export const getReason = (state) =>
  state?.reason ?? PAGES.find(([address]) => address.test(state?.from?.pathname))?.[1];
