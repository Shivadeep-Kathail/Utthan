/** What needs somebody on their dashboard, worked out from their own lists. */

/** 1 pledge, 3 pledges */
export const countPledges = (count) => `${count} ${count === 1 ? 'pledge' : 'pledges'}`;

/** In this order, because the first ones keep a campaign from being seen. */
const CAMPAIGN_TASKS = [
  ['rejected', ({ status }) => status === 'rejected'],
  ['flagged', ({ status }) => status === 'flagged'],
  ['collect', ({ openPledges }) => openPledges > 0],
  ['payout', ({ hasPayoutDetails }) => hasPayoutDetails === false],
];

/** What their campaigns need: { type, campaign }, one campaign can be there twice. */
export const listCampaignTasks = (campaigns) =>
  CAMPAIGN_TASKS.flatMap(([type, isNeeded]) =>
    campaigns.filter(isNeeded).map((campaign) => ({ type, campaign })));

const MOST_PLEDGES = 3;

/**
 * What they promised and wasn't collected yet: { shown, more }, with the
 * earliest day first, and how many there are besides those.
 */
export function listOwnPromises(pledges) {
  const open = pledges
    .filter(({ status }) => status === 'pledged')
    .sort((a, b) => new Date(a.preferredCollectionDate) - new Date(b.preferredCollectionDate));
  return { shown: open.slice(0, MOST_PLEDGES), more: Math.max(open.length - MOST_PLEDGES, 0) };
}
