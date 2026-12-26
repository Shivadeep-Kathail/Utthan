import { useEffect, useState } from 'react';
import { getMyCampaigns } from '@/api/campaigns.api';

/**
 * Why a moderator rejected or flagged this campaign, or ''. Only its creator
 * may know, so it isn't part of the campaign itself and comes from their own
 * list. `isAsked` says whether there can be one. The page works without it.
 */
export function useModerationReason(campaign, isAsked) {
  const [reason, setReason] = useState('');
  const { _id: id } = campaign;

  useEffect(() => {
    if (!isAsked) return undefined;
    let ignore = false;
    getMyCampaigns()
      .then(({ data }) => {
        const own = data?.campaigns?.find(({ _id }) => _id === id);
        if (!ignore) setReason(own?.moderationReason ?? '');
      })
      .catch(() => {});
    return () => { ignore = true; };
  }, [id, isAsked]);

  return isAsked ? reason : '';
}
