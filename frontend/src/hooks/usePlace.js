import { useCallback, useEffect, useRef, useState } from 'react';

const OPTIONS = { timeout: 15_000, maximumAge: 5 * 60 * 1000 };
const PERMISSION_DENIED = 1;

/**
 * Where the visitor is only exists in this variable, until the page is
 * reloaded. It is never saved, and never part of the page's address, which
 * browsers remember and people share. It lets "Back" return to the results.
 */
let remembered = null;

/** About 100 metres exact. That is enough to find campaigns nearby. */
const round = (degrees) => Math.round(degrees * 1000) / 1000;

/**
 * The place to search around.
 *
 *   place   { lng, lat, name }, or null when there is none yet. A place that was
 *           searched for also has a `city`, which is shorter
 *   status  'idle', 'locating', 'refused' (by the visitor or their browser) or
 *           'unavailable' (the device doesn't know where it is)
 *   locate  ask the browser where the visitor is. Only call this after a click
 *   choose  use another place, or null for none
 */
export function usePlace() {
  const [place, setPlace] = useState(remembered);
  const [status, setStatus] = useState('idle');
  const lastRequest = useRef(0);

  const choose = useCallback((next) => {
    lastRequest.current += 1; // an answer still on its way is no longer wanted
    remembered = next && {
      name: next.name,
      city: next.city,
      lng: round(next.lng),
      lat: round(next.lat),
    };
    setPlace(remembered);
    setStatus('idle');
  }, []);

  const locate = useCallback(() => {
    choose(null);
    if (!navigator.geolocation) {
      setStatus('unavailable');
      return;
    }

    setStatus('locating');
    const thisRequest = lastRequest.current;
    const isWanted = () => lastRequest.current === thisRequest;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!isWanted()) return;
        choose({ name: 'your location', lng: coords.longitude, lat: coords.latitude });
      },
      ({ code }) => {
        if (!isWanted()) return;
        setStatus(code === PERMISSION_DENIED ? 'refused' : 'unavailable');
      },
      OPTIONS,
    );
  }, [choose]);

  // Leaving the page
  useEffect(() => () => { lastRequest.current += 1; }, []);

  return { place, status, locate, choose };
}
