import axiosClient from '@/api/axiosClient';

/**
 * "What can you give?" (public). Both send the place in the body and not in
 * the address, so that no server on the way writes it down.
 */

/**
 * Understand a sentence such as "10 blankets and some rice". The server passes
 * the sentence on to Google Gemini, but not the place.
 *
 * Response: { data: { offer: { items, money, time } } }
 *   items  [{ words, quantity | null, unit | null, wanted: [names] }]
 *   money  { amount | null }, or null
 * Errors: 400 (too short or too long), 429 (limit), 503 (not available)
 */
export function readOffer({ text, lng, lat }) {
  return axiosClient.post('/offers/read', { text, lng, lat }).then((res) => res.data);
}

/**
 * Who needs these things? The nearest first, and without the AI.
 *
 * Response: { data }
 *   goods            [{ campaign, items: [{ name, unit, available, quantity | null }] }]
 *   total            how many campaigns need something within `radius` km
 *   totalEverywhere  the same within 200 km
 *   fundraisers      up to six, when `money` is true
 *   events           up to six, when `time` is true
 *   wanted           everything needed within 200 km: [{ name, units, distance }]
 */
export function findMatches({ items, money, time, lng, lat, radius }) {
  return axiosClient
    .post('/offers/matches', { items, money, time, lng, lat, radius })
    .then((res) => res.data);
}
