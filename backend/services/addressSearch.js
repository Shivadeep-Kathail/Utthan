/**
 * Finds places by their name, with the search of OpenStreetMap.
 *
 * It is free, and has rules: one search after the other and at most one a
 * second, say who is asking, and don't ask twice for the same thing. That only
 * works for all visitors together, so their searches go through here.
 * https://operations.osmfoundation.org/policies/nominatim/
 *
 * They get the text of a search, and nothing about who it is from. Answers are
 * remembered in the same way, and only until the server starts again.
 *
 * ADDRESS_SEARCH_URL can be another service with the same format.
 */
const FRONTEND_URL = require('../config/frontendUrl');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

const SEARCH_URL =
  process.env.ADDRESS_SEARCH_URL?.trim() ||
  'https://nominatim.openstreetmap.org/search';
const CONTACT = process.env.ADDRESS_SEARCH_CONTACT?.trim();
const WHO = `Utthan (${[FRONTEND_URL, CONTACT].filter(Boolean).join('; ')})`;

const MAX_TIME = 5 * SECOND; // for one visitor, with the time in the queue
const GAP = 1.1 * SECOND; // from the start of one search to the next
const PAUSE = MINUTE; // after we were refused
const REFUSED = [401, 403, 429, 503];
const MAX_ANSWERS = 1000;

const problem = (text, more) =>
  Object.assign(new Error(`Address search: ${text}`), more);

const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms).unref();
  });

/**
 * Lucknow, Uttar Pradesh. Small places have no city, and some have only a
 * state. New Delhi and Chandigarh say already which state they are in.
 */
const describeCity = ({ address = {}, display_name: fullName }) => {
  const { state } = address;
  const name =
    address.city ??
    address.town ??
    address.village ??
    address.municipality ??
    address.county ??
    address.state_district;
  if (state && name?.includes(state)) return name;
  return [name, state].filter(Boolean).join(', ') || fullName;
};

const toPlace = (found) => ({
  id: found.place_id,
  address: found.display_name,
  city: describeCity(found),
  lng: Number(found.lon),
  lat: Number(found.lat),
});

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

let pausedUntil = 0;
const checkPause = () => {
  if (Date.now() < pausedUntil) {
    throw problem('we were refused a moment ago', { isPaused: true });
  }
};

/** Ask them. Errors from here never have the text or the address in them. */
const ask = async (text, signal) => {
  const url = new URL(SEARCH_URL); // it can have a key in it
  const query = {
    format: 'json',
    addressdetails: 1,
    limit: 5,
    // Otherwise every place is written in its own language
    'accept-language': 'en',
    q: text,
  };
  Object.entries(query).forEach(([name, value]) =>
    url.searchParams.set(name, value),
  );

  let res;
  let body;
  try {
    res = await fetch(url, { headers: { 'User-Agent': WHO }, signal });
    body = await res.text();
  } catch (err) {
    throw problem(`the request failed (${err.cause?.code ?? err.name})`);
  }

  const { status } = res;
  if (REFUSED.includes(status)) {
    pausedUntil = Date.now() + PAUSE;
    throw problem(`refused with ${status}, so it isn't asked for a minute`, {
      status,
    });
  }
  const found = parse(body);
  // How LocationIQ says that there is no such place
  if (status === 404 && found?.error === 'Unable to geocode') return [];
  if (status !== 200) throw problem(`it answered ${status}`, { status });
  if (!Array.isArray(found)) {
    throw problem("the answer isn't a list of places", { status });
  }
  return found.map(toPlace);
};

let lastTurn = Promise.resolve(); // done when the next search may start

const askInTurn = async (text, signal) => {
  const before = lastTurn;
  const { promise, resolve: endTurn } = Promise.withResolvers();
  lastTurn = promise;
  await before;

  let gap;
  try {
    if (signal.aborted) return []; // nobody is waiting for it any more
    checkPause();
    gap = wait(GAP);
    return await ask(text, signal);
  } finally {
    Promise.resolve(gap).then(endTurn);
  }
};

/** The places, or an error when that takes too long. */
const askInTime = async (text) => {
  const controller = new AbortController();
  let timer;
  const isLate = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(problem(`no answer within ${MAX_TIME / SECOND} seconds`));
    }, MAX_TIME);
  });
  try {
    return await Promise.race([askInTurn(text, controller.signal), isLate]);
  } finally {
    clearTimeout(timer);
  }
};

// The key of both is the text in small letters
const answers = new Map(); // → { places, until }, the oldest first
const searches = new Map(); // → the search for it that is on its way

const recall = (key) => {
  const answer = answers.get(key);
  if (answer && Date.now() < answer.until) return answer.places;
  answers.delete(key);
  return null;
};

const remember = (key, places) => {
  answers.set(key, { places, until: Date.now() + DAY });
  if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value);
  return places;
};

/**
 * Up to five places, as [{ id, address, city, lng, lat }]. The address has all
 * parts, and `city` only the city and state.
 *
 * Fails after 5 seconds, and at once when we were refused a moment ago
 * (`isPaused`). The error has the `status` of the answer, if there was one.
 */
exports.search = async (typed) => {
  const text = typed.trim().replace(/\s+/g, ' ');
  const key = text.toLowerCase();
  const known = recall(key);
  if (known) return known;
  checkPause();

  if (!searches.has(key)) {
    const search = askInTime(text)
      .then((places) => remember(key, places))
      .finally(() => searches.delete(key));
    searches.set(key, search);
  }
  return searches.get(key);
};
