import axiosClient from '@/api/axiosClient';

/**
 * Which AI features the server offers (public).
 * Response: { data: { suggestTags: boolean, readOffers: boolean } }
 */
export function getAiStatus() {
  return axiosClient.get('/ai/status').then((res) => res.data);
}

/**
 * Suggest a category and tags for a campaign's title and description. The
 * server passes these two texts on to Google Gemini.
 *
 * Response: { data: { suggestions: { category: string | null, tags } } }
 * Errors: 400 (too short or too long), 429 (daily limit), 503 (not available)
 */
export function suggestTags({ title, description }) {
  return axiosClient
    .post('/ai/suggest-tags', { title, description })
    .then((res) => res.data);
}
