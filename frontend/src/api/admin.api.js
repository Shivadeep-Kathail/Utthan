import axiosClient from '@/api/axiosClient';

/**
 * Admin API calls for campaign moderation and user management.
 *
 * /api/admin/campaigns — admins and moderators. Permanent delete is admin only.
 * /api/admin/users     — admins only.
 * Convention: every function returns the parsed JSON body (response.data).
 *
 * Response shape (listings):
 *   { status, results, total, page, totalPages, data: { campaigns | users } }
 *
 * Response shape (single/actions):
 *   { status, data: { campaign | user } }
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

// ── Users ──────────────────────────────────────────────────────

/**
 * List users.
 * @param {object} params
 *   search — part of a name or email
 *   role   — user | moderator | admin
 *   state  — active | deactivated | deleted
 *   page, limit
 */
export function getUsers(params = {}) {
  return axiosClient.get('/admin/users', { params }).then((res) => res.data);
}

/**
 * One user, and how much they have done on the site.
 * Response: { data: { user, activity: { campaigns, donations, pledges, participations } } }
 */
export function getUser(id) {
  return axiosClient.get(`/admin/users/${id}`).then((res) => res.data);
}

/** Errors: 409 (deactivated, or already has this role) */
export function changeUserRole(id, role) {
  return axiosClient
    .patch(`/admin/users/${id}/role`, { role })
    .then((res) => res.data);
}

/** Log a user out for good and flag their live campaigns. 409 for admins. */
export function deactivateUser(id) {
  return axiosClient
    .patch(`/admin/users/${id}/deactivate`)
    .then((res) => res.data);
}

export function recoverUser(id) {
  return axiosClient
    .patch(`/admin/users/${id}/recover`)
    .then((res) => res.data);
}

/** Erases the details of a deactivated user for good. Returns 204. 409 for admins and demo accounts. */
export function permanentlyDeleteUser(id) {
  return axiosClient.delete(`/admin/users/${id}`);
}
