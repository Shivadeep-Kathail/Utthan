import { useCallback, useEffect, useState } from 'react';
import { getCampaignBySlug, getContact, getPayoutDetails } from '@/api/campaigns.api';
import { useAuth } from '@/context/AuthContext';
import { asksFor } from '@/utils/needs';

const LOADING = {
  campaign: null,
  isOrganiser: false,
  mayEdit: false,
  isPayoutUnknown: false,
  isContactUnknown: false,
  error: null,
};

/**
 * A campaign as it is saved, with its payout and contact details, for the form
 * to edit it. It is never loaded again by itself, because that could undo what
 * is typed.
 *
 *   campaign          null while it is loading
 *   isOrganiser       it is their own campaign
 *   mayEdit           it is, or they are an admin
 *   isPayoutUnknown   the payout details couldn't be loaded
 *   isContactUnknown  the contact details couldn't be loaded
 *   error, reload     when the campaign couldn't be loaded
 *
 * For another campaign, use this in a component with another `key`.
 */
export function useCampaignToEdit(slug) {
  const { user } = useAuth();
  const userId = user?._id;
  const isAdmin = user?.role === 'admin';
  const [loaded, setLoaded] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isLatest = true;
    const load = async () => {
      const { data: { campaign } } = await getCampaignBySlug(slug);
      const isOrganiser = campaign.creator?._id === userId;
      const mayEdit = isOrganiser || isAdmin;
      const answer = { ...LOADING, campaign, isOrganiser, mayEdit };
      if (!mayEdit) return answer;
      // Without one of them, the rest can still be changed
      const [payout, contact] = await Promise.allSettled([
        asksFor(campaign, 'money') ? getPayoutDetails(slug) : null,
        campaign.hasContact ? getContact(slug) : null,
      ]);
      return {
        ...answer,
        campaign: { ...campaign, ...payout.value?.data, ...contact.value?.data },
        isPayoutUnknown: payout.status === 'rejected',
        isContactUnknown: contact.status === 'rejected',
      };
    };
    load()
      .catch((error) => ({ ...LOADING, error }))
      .then((answer) => { if (isLatest) setLoaded(answer); });
    return () => { isLatest = false; };
  }, [slug, userId, isAdmin, attempt]);

  const reload = useCallback(() => {
    setLoaded(LOADING);
    setAttempt((last) => last + 1);
  }, []);

  return { ...loaded, reload };
}
