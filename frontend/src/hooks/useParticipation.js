import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  getParticipationStatus,
  joinCampaign,
  leaveCampaign,
} from '@/api/campaigns.api';
import { useAuth } from '@/context/AuthContext';
import { getTrackName } from '@/utils/ownGifts';

/**
 * Joining and leaving a campaign that looks for people. Nothing changes on the
 * screen until the server has confirmed it.
 *
 *   hasJoined
 *   isChecking   whether they have joined is still being asked
 *   isJoining    joining is being sent
 *   error        why it couldn't be done, or ''
 *   join, leave
 *
 * `gift` comes from useGift.
 */
export function useParticipation({ campaign, gift }) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [hasJoined, setHasJoined] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isChecking, setIsChecking] = useState(isAuthenticated);
  const [error, setError] = useState('');

  const { slug } = campaign;

  useEffect(() => {
    if (!isAuthenticated || authLoading) return undefined;

    let cancelled = false;
    setIsChecking(true);
    getParticipationStatus(slug)
      .then((res) => {
        if (!cancelled) setHasJoined(res.data?.joined ?? false);
      })
      .catch(() => {
        // The server still refuses to join twice
      })
      .finally(() => {
        if (!cancelled) setIsChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, isAuthenticated, authLoading]);

  const join = async () => {
    setError('');
    setIsJoining(true);
    gift.start({ [getTrackName(campaign, 'people')]: 1 });
    try {
      await joinCampaign(slug);
      await gift.confirm();
      setHasJoined(true);
      gift.thank('You have joined this campaign!');
    } catch (err) {
      if (err?.status === 409) {
        // In another tab. Their place has been counted already
        toast.info('You have already joined this campaign.');
        setHasJoined(true);
      } else {
        setError(err?.message ?? 'Failed to join campaign.');
      }
      gift.stop();
    } finally {
      setIsJoining(false);
    }
  };

  const leave = async () => {
    setError('');
    gift.start({});
    try {
      await leaveCampaign(slug);
      await gift.confirm();
      setHasJoined(false);
      toast.success('You have left this campaign.');
      gift.thank('');
    } catch (err) {
      if (err?.status === 409) {
        toast.info('You have already left this campaign.');
        setHasJoined(false);
      } else {
        setError(err?.message ?? 'Failed to leave campaign.');
      }
      gift.stop();
    }
  };

  return { hasJoined, isChecking, isJoining, error, join, leave };
}
