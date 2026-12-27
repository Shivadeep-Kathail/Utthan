import { useCallback } from 'react';
import { useList } from '@/hooks/useList';

/**
 * What came in for a campaign, for its creator, see useList. `request` is one
 * of campaigns.api.js, and `name` is where its answer has the list. Both must
 * stay the same between renders.
 */
export function useCampaignList(request, name, { slug }) {
  const load = useCallback(
    async () => (await request(slug)).data?.[name] ?? [],
    [request, name, slug],
  );
  return useList(load);
}
