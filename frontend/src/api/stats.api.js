import axiosClient from '@/api/axiosClient';

/**
 * What everyone on Utthan has done so far (public, at most five minutes old).
 * Response: { data: { stats: { amountRaised, activeCampaigns, participants,
 *   itemsCollected } } }
 */
export function getStats() {
  return axiosClient.get('/stats').then((res) => res.data);
}
