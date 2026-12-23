import axiosClient from '@/api/axiosClient';

/**
 * Admin API calls for campaign moderation.
 *
 * Route mount: /api/admin/campaigns
 * All endpoints require admin or moderator role. Permanent delete is admin only.
 * Convention: every function returns the parsed JSON body (response.data).
 *
 * Response shape (listings):
 *   { status, results, total, page, totalPages, data: { campaigns } }
 *
 * Response shape (single/actions):
 *   { status, data: { campaign } }
 */

// ── Campaign Listings ──────────────────────────────────────────

/**
 * List campaigns for one admin tab.
 * @param {string} tab — pending | active | flagged | rejected | closed | deleted | all
 */
export function getAdminCampaigns(tab, params = {}) {
  const path = tab === 'all' ? '' : `/${tab}`;
  return axiosClient
    .get(`/admin/campaigns${path}`, { params })
    .then((res) => res.data);
}

/** How many campaigns each tab holds. Response: { data: { counts } } */
export function getCampaignCounts() {
  return axiosClient
    .get('/admin/campaigns/counts')
    .then((res) => res.data);
}

/** One campaign with its moderation history. */
export function getAdminCampaign(id) {
  return axiosClient
    .get(`/admin/campaigns/${id}`)
    .then((res) => res.data);
}

// ── Campaign Actions ───────────────────────────────────────────

/**
 * Approve, reject, flag, reinstate, close, soft-delete or restore a campaign.
 *
 * @param {string} action — the action's name in the URL
 * @param {object} body
 *   reason     — required by reject and flag (10 to 500 characters)
 *   reviewedAt — updatedAt of the version that was reviewed. The backend
 *                answers 409 if the campaign was edited since.
 */
export function moderateCampaign(id, action, body = {}) {
  return axiosClient
    .patch(`/admin/campaigns/${id}/${action}`, body)
    .then((res) => res.data);
}

/** Permanently delete a soft-deleted campaign (admin only). Returns 204. */
export function permanentlyDeleteCampaign(id) {
  return axiosClient.delete(`/admin/campaigns/${id}`);
}
