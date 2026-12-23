import { useCallback, useEffect, useRef, useState } from 'react';
import { getCampaignBySlug } from '@/api/campaigns.api';
import { useLiveProgress } from '@/context/live';
import { withProgress } from '@/utils/campaigns';

/**
 * One campaign, with totals that change while it is on the screen.
 *
 *   setCampaign  show a change before the server has confirmed it
 *   reload       load it again after an error, with a spinner
 *   refresh      load it again quietly
 *
 * For another campaign, use this in a component with another `key`.
 */
export function useCampaign(slug) {
  const [campaign, setCampaign] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const lastRequest = useRef(0);
  const lastProgress = useRef(null);

  const load = useCallback(async ({ isQuiet }) => {
    lastRequest.current += 1;
    const number = lastRequest.current;
    // Otherwise this one was overtaken by a newer request, and is out of date
    const isLatest = () => number === lastRequest.current;
    const progressBefore = lastProgress.current;

    if (!isQuiet) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const { data } = await getCampaignBySlug(slug);
      if (!isLatest()) return;
      // Newer totals may have come in while this answer was on its way
      const progress = lastProgress.current;
      setCampaign(
        progress === progressBefore ? data.campaign : withProgress(data.campaign, progress),
      );
    } catch (err) {
      // Quietly: what is on the screen is good enough
      if (isLatest() && !isQuiet) setError(err);
    } finally {
      if (isLatest()) setIsLoading(false);
    }
  }, [slug]);

  const reload = useCallback(() => load({ isQuiet: false }), [load]);
  const refresh = useCallback(() => load({ isQuiet: true }), [load]);

  useEffect(() => { reload(); }, [reload]);

  const showProgress = useCallback((progress) => {
    lastProgress.current = progress;
    setCampaign((current) => current && withProgress(current, progress));
  }, []);
  useLiveProgress(slug, showProgress);

  return { campaign, setCampaign, isLoading, error, reload, refresh };
}
