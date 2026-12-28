import { useCallback, useEffect, useState } from 'react';
import { getAdminCampaign } from '@/api/admin.api';

// Somebody who only passes a campaign on the way to another one doesn't load
// it. The server allows a limited number of requests
const DELAY_MS = 150;

/**
 * One campaign with its history, for a moderator: { campaign, error, isLoading,
 * reload }. Always a fresh copy, so what was reviewed is what gets approved:
 * the server refuses it when the creator has edited the campaign since.
 */
export function useCampaignReview(id) {
  const [state, setState] = useState({ campaign: null, error: null, isLoading: true });

  const reload = useCallback(async () => {
    setState((current) => ({ ...current, isLoading: true }));
    try {
      const { data } = await getAdminCampaign(id);
      setState({ campaign: data.campaign, error: null, isLoading: false });
    } catch (error) {
      setState({ campaign: null, error, isLoading: false });
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(reload, DELAY_MS);
    return () => clearTimeout(timer);
  }, [reload]);

  return { ...state, reload };
}
