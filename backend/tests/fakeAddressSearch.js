/**
 * Stands in for the address search of OpenStreetMap, with the part of it that
 * services/addressSearch.js uses. It finds the same place whatever is asked.
 *
 * https://nominatim.org/release-docs/latest/api/Search/
 */
const HOST = 'nominatim.openstreetmap.org';
const NAGPUR = {
  place_id: 1,
  display_name: 'Nagpur, India',
  lat: '21.14',
  lon: '79.08',
};

const addressSearch = {
  HOST,
  NAGPUR,
  /** Every request, as { url, headers, signal }. */
  asked: [],
  find: () => Response.json([NAGPUR]),
  /** A test can replace this to act like it refuses, is slow or is down. */
  respond: (request) => addressSearch.find(request),
  /** What fetch gives for an address of it. */
  fetch: async (address, { method = 'GET', headers, signal }) => {
    const url = new URL(address);
    if (`${method} ${url.pathname}` !== 'GET /search') {
      return new Response('<h1>Not found</h1>', { status: 404 });
    }
    const request = { url, headers, signal };
    addressSearch.asked.push(request);
    return addressSearch.respond(request);
  },
};

module.exports = addressSearch;
