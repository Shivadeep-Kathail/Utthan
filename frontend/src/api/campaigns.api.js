import axiosClient from '@/api/axiosClient';

/**
 * Campaign API calls.
 *
 * Route mount: /api/campaign (singular — verified from backend app.js).
 * Convention: every function returns the parsed JSON body (response.data).
 *
 * Query params supported by the backend (via ApiFeatures):
 *   type               — what campaigns need: 'goods-donation' also finds the
 *                        community drives that collect goods, and so on
 *   category           — direct equality filter
 *   tags               — one tag that the campaigns must have
 *   sort               — comma-separated, `-` prefix for desc (default: -createdAt)
 *   fields             — comma-separated field selection
 *   page               — 1-indexed (default: 1)
 *   limit              — items per page, clamped to [1, 100] (default: 25)
 *   [field][gte|gt|lte|lt] — comparison operators
 * Lists also return total and totalPages.
 */

// ── Public (no auth required) ──────────────────────────────────

/**
 * List campaigns (public). Backend already scopes to active + closed,
 * non-deleted campaigns — no status filter needed from the frontend.
 */
export function getCampaigns(params = {}) {
  return axiosClient
    .get('/campaign', { params })
    .then((res) => res.data);
}

/**
 * Active campaigns around a place (public), nearest first, each with its
 * `distance` in km. At most 100; `total` counts all of them.
 *
 * search: lng, lat, radius (1 to 200 km, default 25), type, category, tags.
 * It is sent in the body, so that the place is never part of an address.
 */
export function getNearbyCampaigns(search) {
  return axiosClient
    .post('/campaign/nearby', search)
    .then((res) => res.data);
}

/**
 * The 50 most used tags of public campaigns (public), the most used first.
 * Response: { status, results, data: { tags: [{ tag, campaigns }] } }
 */
export function getTags() {
  return axiosClient
    .get('/campaign/tags')
    .then((res) => res.data);
}

/**
 * Get a single campaign by slug. Active and closed campaigns are public;
 * others are 404 unless you are the creator, a moderator or an admin.
 * Backend populates creator with name only. `hasContact` says whether
 * getContact has anything.
 */
export function getCampaignBySlug(slug) {
  return axiosClient
    .get(`/campaign/${slug}`)
    .then((res) => res.data);
}

// ── Protected (require auth cookie) ────────────────────────────

/**
 * Create a new campaign.
 * Backend sets creator from the cookie and defaults status to 'pending'.
 */
export function createCampaign(data) {
  return axiosClient
    .post('/campaign', data)
    .then((res) => res.data);
}

/**
 * List the logged-in user's own campaigns (all statuses).
 * NOT paginated — returns the full array. Each campaign also has
 * hasPayoutDetails (fundraising) and moderationReason (rejected/flagged).
 * Response: { status, results, data: { campaigns } }
 */
export function getMyCampaigns() {
  return axiosClient
    .get('/campaign/my-campaigns')
    .then((res) => res.data);
}

/**
 * Update a campaign by slug.
 * Backend allows: title, description, category, tags, coverImage, images,
 * location, payoutDetails, contactPhone, contactEmail, and the dates of an event.
 * Key changes to a live campaign set it back to pending.
 * Errors: 409 (flagged/closed, or it was moderated at the same moment)
 * Response: { status, data: { campaign } }
 */
export function updateCampaign(slug, data) {
  return axiosClient
    .patch(`/campaign/${slug}`, data)
    .then((res) => res.data);
}

/**
 * End your own active campaign. Nobody can open it again.
 * Errors: 403 (not the creator), 409 (not active)
 * Response: { status, data: { campaign } }
 */
export function endCampaign(slug) {
  return axiosClient
    .patch(`/campaign/${slug}/end`)
    .then((res) => res.data);
}

/**
 * Soft-delete a campaign by slug.
 * Backend sets isDeleted: true. Returns 204 (no body).
 */
export function deleteCampaign(slug) {
  return axiosClient
    .delete(`/campaign/${slug}`);
}

// ── Participation (require auth cookie) ────────────────────────

/**
 * Join a participation campaign.
 * Backend validates: active status, participation type, not own campaign,
 * not already joined, participant limit not reached.
 * Response (201): { status, data: { participant } }
 * Errors: 400 (not active / not participation / own campaign / full),
 *         409 (already joined), 404 (not found)
 */
export function joinCampaign(slug) {
  return axiosClient
    .post(`/campaign/${slug}/join`)
    .then((res) => res.data);
}

/**
 * Leave a participation campaign.
 * Response (200): { status, message }
 * Errors: 409 (not joined), 404 (not found)
 */
export function leaveCampaign(slug) {
  return axiosClient
    .delete(`/campaign/${slug}/leave`)
    .then((res) => res.data);
}

/**
 * Get participant list for a campaign.
 * Restricted to campaign creator or admin.
 * Response: { status, results, data: { participants } }
 * Errors: 403 (not creator/admin), 404 (not found)
 */
export function getParticipants(slug) {
  return axiosClient
    .get(`/campaign/${slug}/participants`)
    .then((res) => res.data);
}

/**
 * Get donations received for a campaign (campaign creator or admin only).
 *
 * @param {string} slug — campaign slug
 * @returns {{ status, results, data: { donations } }}
 */
export function getCampaignDonations(slug) {
  return axiosClient
    .get(`/campaign/${slug}/donations`)
    .then((res) => res.data);
}

/**
 * Check whether the current user has joined a participation campaign.
 * Response: { status, data: { joined: boolean } }
 */
export function getParticipationStatus(slug) {
  return axiosClient
    .get(`/campaign/${slug}/participation`)
    .then((res) => res.data);
}

/**
 * Get all participation campaigns the current user has joined.
 * Response: { status, results, data: { participations } }
 * Each participation: { _id, createdAt, campaign: { _id, title, slug, status } | null }
 */
export function getMyParticipations() {
  return axiosClient
    .get('/campaign/my-participations')
    .then((res) => res.data);
}

/**
 * The event pass of whoever is logged in, for a campaign they joined.
 * Response: { status, data: { pass: { participation, name, campaign,
 *   eventStart, eventEnd, address, createdAt } } }
 * `participation` is its ID, and `createdAt` the time of the server.
 * Errors: 404 (not joined, or no such campaign), 409 (there is none now)
 */
export function getEventPass(slug) {
  return axiosClient
    .get(`/campaign/${slug}/pass`)
    .then((res) => res.data);
}

/**
 * Get payout details for a campaign (creator or admin only).
 * Response: { status, data: { payoutDetails } }
 */
export function getPayoutDetails(slug) {
  return axiosClient
    .get(`/campaign/${slug}/payout-details`)
    .then((res) => res.data);
}

/**
 * How to reach the organiser of a campaign. Only what there is.
 * Response: { status, data: { contactPhone, contactEmail } }
 * Errors: 404 (there is nothing), 429 (opened too many)
 */
export function getContact(slug) {
  return axiosClient
    .get(`/campaign/${slug}/contact`)
    .then((res) => res.data);
}

/**
 * Upload a single image file.
 *
 * Uses multipart/form-data — the Content-Type header is explicitly
 * set to undefined so the browser auto-generates the correct
 * multipart boundary. axiosClient defaults to application/json
 * which would break file uploads.
 *
 * Returns: { status, data: { url } }. Show it with CampaignImage.
 * Errors: 400 (not an image, too large), 503 (it can't be stored right now)
 */
export function uploadImage(file, options) {
  const formData = new FormData();
  formData.append('image', file);

  return axiosClient
    .post('/upload', formData, {
      headers: { 'Content-Type': undefined },
      ...options,
    })
    .then((res) => res.data);
}
