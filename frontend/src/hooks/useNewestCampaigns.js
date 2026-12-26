import { useCallback, useEffect, useState } from 'react';
import { getCampaigns } from '@/api/campaigns.api';

const LIMIT = 4;
const FRESH_FOR = 60_000;

/**
 * The last answer, until the page is reloaded. With it, Back returns to the
 * same campaigns in the same place, and not to an empty page that moves.
 */
let remembered = null;

/**
 * The newest campaigns that are open.
 *
 *   campaigns  a list, or null while there is no answer
 *   error      why there is none
 *   retry      ask again after an error
 *   leaveOut   take one out by its slug, because it has closed
 */
export function useNewestCampaigns() {
  const [state, setState] = useState({ campaigns: remembered?.campaigns ?? null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (remembered && Date.now() - remembered.at < FRESH_FOR) return undefined;
    let ignore = false;
    getCampaigns({ status: 'active', limit: LIMIT, sort: '-createdAt' })
      .then(({ data: { campaigns } }) => {
        remembered = { campaigns, at: Date.now() };
        if (!ignore) setState({ campaigns, error: null });
      })
      .catch((error) => {
        // Older ones are better than none
        if (!ignore) setState(({ campaigns }) => ({ campaigns, error: campaigns ? null : error }));
      });
    return () => { ignore = true; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ campaigns: null, error: null });
    setAttempt((number) => number + 1);
  }, []);

  const leaveOut = useCallback((slug) => {
    const isOther = (campaign) => campaign.slug !== slug;
    if (remembered) remembered = { ...remembered, campaigns: remembered.campaigns.filter(isOther) };
    setState((now) => ({ ...now, campaigns: now.campaigns?.filter(isOther) ?? null }));
  }, []);

  return { ...state, retry, leaveOut };
}
