/**
 * Finds places by name with Nominatim, the search of OpenStreetMap.
 *
 * It is a free service with rules: at most one search per second, no searching
 * while somebody types, and no asking twice for the same thing.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const TIMEOUT = 10_000;

const answers = new Map();

/**
 * Lucknow, Uttar Pradesh. Small places have no city, and some have only a
 * state. New Delhi and Chandigarh say already which state they are in.
 */
function describeCity({ address = {}, display_name: fullName }) {
  const { city, town, village, municipality, county, state_district: district, state } = address;
  const name = city ?? town ?? village ?? municipality ?? county ?? district;
  if (state && name?.includes(state)) return name;
  return [name, state].filter(Boolean).join(', ') || fullName;
}

/**
 * Up to five places, as [{ id, address, city, lng, lat }]. The address has all
 * parts, and `city` only the city and state.
 */
export async function searchAddresses(text) {
  const key = text.trim().toLowerCase();
  if (answers.has(key)) return answers.get(key);

  const params = new URLSearchParams({
    format: 'json', addressdetails: 1, limit: 5, q: text.trim(),
  });
  const res = await fetch(`${SEARCH_URL}?${params}`, {
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);

  const places = (await res.json()).map((place) => ({
    id: place.place_id,
    address: place.display_name,
    city: describeCity(place),
    lng: Number(place.lon),
    lat: Number(place.lat),
  }));
  answers.set(key, places);
  return places;
}
