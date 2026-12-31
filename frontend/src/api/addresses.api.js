import axiosClient from '@/api/axiosClient';

// The server gives up after 5 seconds. This is for when it can't be reached
const TIMEOUT = 8000;

/**
 * Find places by name (public), up to five. The server asks OpenStreetMap,
 * which doesn't allow a search on every letter.
 *
 * Response: { status, results, data: { places: [{ id, address, city, lng, lat }] } }
 * The address has all parts, and `city` only the city and state.
 * Errors: 429 (searched too many times), 503 (not available right now)
 */
export function searchAddresses(text) {
  return axiosClient
    .post('/places/search', { text }, { timeout: TIMEOUT })
    .then((res) => res.data);
}
