import { useCallback, useEffect, useRef, useState } from 'react';
import { getCampaignPledges } from '@/api/goodsDonations.api';

// The API only accepts a limited number of requests
const MIN_INTERVAL = 10_000;

/**
 * Everyone's pledges for a campaign, for its creator.
 *
 *   pledges        null until they are loaded
 *   error          why they couldn't be, until they are
 *   isLoading
 *   reload         load them again, after an error
 *   showFinished   show that one was collected or released, as the server has saved it
 *
 * They are loaded again when the numbers of the campaign's items change,
 * because somebody pledged, cancelled, released or collected. On the campaign page these
 * numbers are live.
 */
export function useCampaignPledges({ slug, items }) {
  const [pledges, setPledges] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const lastRequest = useRef(0);
  const lastLoad = useRef(0);

  const reload = useCallback(async () => {
    lastRequest.current += 1;
    const number = lastRequest.current;
    lastLoad.current = Date.now();
    // Otherwise it was overtaken by something newer
    const isLatest = () => number === lastRequest.current;
    setIsLoading(true);
    try {
      const { data } = await getCampaignPledges(slug);
      if (!isLatest()) return;
      setPledges(data.donations);
      setError(null);
    } catch (err) {
      if (isLatest()) setError(err);
    }
    if (isLatest()) setIsLoading(false);
  }, [slug]);

  const numbers = JSON.stringify(items);
  useEffect(() => {
    const wait = lastLoad.current + MIN_INTERVAL - Date.now();
    const timer = setTimeout(reload, Math.max(wait, 0));
    return () => clearTimeout(timer);
  }, [reload, numbers]);

  const showFinished = ({ _id, status, collectedAt }) => {
    lastRequest.current += 1; // an answer on its way may not know it yet
    setIsLoading(false);
    setPledges((current) =>
      current.map((pledge) =>
        pledge._id === _id ? { ...pledge, status, collectedAt } : pledge,
      ),
    );
  };

  return { pledges, error, isLoading, reload, showFinished };
}
