import { useCallback, useEffect, useState } from 'react';
import { getCampaigns } from '@/api/campaigns.api';
import { isStillOpen } from '@/utils/campaigns';

const LIMIT = 4;
const LIMIT_OF_OTHERS = 50; // in the one request for older ones
const FRESH_FOR = 60_000;

/**
 * The last answer, until the page is reloaded. With it, Back returns to the
 * same campaigns in the same place, and not to an empty page that moves.
 */
let remembered = null; // { lists, at }
const NOTHING = { campaigns: null, others: [] };

const ask = (limit) => getCampaigns({ status: 'active', limit, sort: '-createdAt' });

/**
 * The newest campaigns, and `others`: older ones that are still open, when none
 * of the newest is. It asks for those once and never again, so it may find none.
 */
async function load() {
  const { data: { campaigns }, total } = await ask(LIMIT);
  if (campaigns.some(isStillOpen) || !(total > LIMIT)) return { campaigns, others: [] };
  try {
    const { data } = await ask(LIMIT_OF_OTHERS);
    return { campaigns, others: data.campaigns.filter(isStillOpen).slice(0, LIMIT) };
  } catch {
    return { campaigns, others: [] };
  }
}

/**
 * The newest campaigns that are active.
 *
 *   campaigns  a list, or null while there is no answer
 *   choices    those of which one is shown by itself. The same list, or older
 *              ones when nobody can give anything to the newest any more
 *   error      why there is no answer
 *   retry      ask again after an error
 *   leaveOut   take one out by its slug, because it has closed
 */
export function useNewestCampaigns() {
  const [state, setState] = useState({ ...(remembered?.lists ?? NOTHING), error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (remembered && Date.now() - remembered.at < FRESH_FOR) return undefined;
    let ignore = false;
    load()
      .then((lists) => {
        remembered = { lists, at: Date.now() };
        if (!ignore) setState({ ...lists, error: null });
      })
      .catch((error) => {
        // Older ones are better than none
        if (!ignore) setState((now) => ({ ...now, error: now.campaigns ? null : error }));
      });
    return () => { ignore = true; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ ...NOTHING, error: null });
    setAttempt((number) => number + 1);
  }, []);

  const leaveOut = useCallback((slug) => {
    const isOther = (campaign) => campaign.slug !== slug;
    const without = ({ campaigns, others }) => ({
      campaigns: campaigns?.filter(isOther) ?? null,
      others: others.filter(isOther),
    });
    if (remembered) remembered = { ...remembered, lists: without(remembered.lists) };
    setState((now) => ({ ...now, ...without(now) }));
  }, []);

  const { campaigns, others, error } = state;
  const choices = others.length > 0 ? others : campaigns;
  return { campaigns, choices, error, retry, leaveOut };
}
