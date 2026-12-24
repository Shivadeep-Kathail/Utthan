import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  getParticipationStatus,
  joinCampaign,
  leaveCampaign,
} from '@/api/campaigns.api';
import { useAuth } from '@/context/AuthContext';

/**
 * Joining and leaving a campaign. Only `isAsked` when it looks for people.
 *
 * The screen changes at once and is put back when the server refuses.
 * `setCampaign` changes the campaign on the screen, `onChange` loads it again.
 */
export function useParticipation({ campaign, isAsked, setCampaign, onChange }) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [hasJoined, setHasJoined] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  const { slug } = campaign;

  useEffect(() => {
    if (!isAsked || !isAuthenticated || authLoading) return;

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
  }, [slug, isAsked, isAuthenticated, authLoading]);

  const addToCount = (change) =>
    setCampaign((prev) => ({
      ...prev,
      participantCount: Math.max((prev.participantCount ?? 0) + change, 0),
    }));

  // ── Join campaign (participation) ──────────────────────────────
  const join = async () => {
    setIsSaving(true);

    // Optimistic update
    setHasJoined(true);
    addToCount(1);

    try {
      await joinCampaign(campaign.slug);
      toast.success('You have joined this campaign!');
      // Quietly reconcile with the server in the background
      onChange();
    } catch (err) {
      if (err?.status === 409) {
        // Already joined — keep the flipped state, but not the raised count
        toast.info('You have already joined this campaign.');
        onChange();
        return;
      }
      // Rollback optimistic update on any other error
      setHasJoined(false);
      addToCount(-1);
      toast.error(err?.message ?? 'Failed to join campaign.');
      // It may have filled up or closed in the meantime
      onChange();
    } finally {
      setIsSaving(false);
    }
  };

  // ── Leave campaign (participation) ─────────────────────────────
  const leave = async () => {
    setIsSaving(true);

    // Optimistic update
    setHasJoined(false);
    addToCount(-1);

    try {
      await leaveCampaign(campaign.slug);
      toast.success('You have left this campaign.');
      // Quietly reconcile with the server in the background
      onChange();
    } catch (err) {
      if (err?.status === 409) {
        // Already left — keep the flipped state, but not the lowered count
        toast.info('You have already left this campaign.');
        onChange();
        return;
      }
      // Rollback optimistic update
      setHasJoined(true);
      addToCount(1);
      toast.error(err?.message ?? 'Failed to leave campaign.');
      // The count may have changed in the meantime
      onChange();
    } finally {
      setIsSaving(false);
    }
  };

  return { hasJoined, isSaving, isChecking, join, leave };
}
