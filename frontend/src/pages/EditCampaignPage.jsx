import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { PenLine, AlertCircle } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { getCampaignBySlug, updateCampaign, getPayoutDetails } from '@/api/campaigns.api';
import { CampaignForm } from '@/components/campaigns/CampaignForm';
import { useNavigateWhileOpen } from '@/hooks/useNavigateWhileOpen';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';

/** Changing any of these on a live campaign sends it back for review. */
const REVIEWED_FIELDS = ['title', 'description', 'category', 'tags', 'coverImage', 'images'];

/** The gallery and the tags are lists, so compare what is in them. */
const isChanged = (value, before) =>
  JSON.stringify(value) !== JSON.stringify(before);

/** What the creator should know before saving, by campaign status. */
const SAVE_NOTES = {
  pending: 'Your campaign will be reviewed before going live.',
  active:
    'Location and payout details are saved right away. Any other change is reviewed again.',
  rejected: 'Saving will submit your campaign for review again.',
};

/**
 * Starts afresh for every campaign. The form only reads its values once, so
 * otherwise it could show one campaign and save it as another.
 */
function EditCampaignPage() {
  const { slug } = useParams();
  return <EditCampaign key={slug} slug={slug} />;
}

/**
 * EditCampaign — edit an existing campaign.
 *
 * Uses the shared CampaignForm component in "edit" mode.
 * Fetches the campaign data by slug, pre-fills the form,
 * and submits changes via PATCH /api/campaign/:slug.
 *
 * For fundraising campaigns, also loads payout details from the
 * dedicated endpoint and merges them into the initial data.
 *
 * What a creator can change depends on the campaign's status:
 *   pending, rejected — everything the form allows
 *   active            — everything, but key changes hide it until reviewed,
 *                       so they are asked to confirm first
 *   flagged, closed   — payout details only (fundraising)
 * Admins editing someone else's campaign don't trigger a review.
 */
function EditCampaign({ slug }) {
  const navigate = useNavigateWhileOpen();
  const { user } = useAuth();
  const [campaign, setCampaign] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [isPayoutUnknown, setIsPayoutUnknown] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form data waiting for the creator to confirm a new review
  const [unconfirmed, setUnconfirmed] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchCampaign() {
      try {
        const res = await getCampaignBySlug(slug);
        const campaignData = res.data.campaign;

        // For fundraising campaigns, also load payout details
        if (campaignData.type === 'fundraising') {
          try {
            const payoutRes = await getPayoutDetails(slug);
            campaignData.payoutDetails = payoutRes.data.payoutDetails;
          } catch {
            if (!cancelled) setIsPayoutUnknown(true);
          }
        }

        if (!cancelled) {
          setCampaign(campaignData);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err.message || 'Failed to load campaign.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchCampaign();
    return () => { cancelled = true; };
  }, [slug]);

  const isCreator = campaign?.creator?._id === user?._id;

  const save = async (data) => {
    setIsSubmitting(true);
    try {
      const res = await updateCampaign(slug, data);
      const updated = res.data.campaign;
      const needsReview =
        updated.status === 'pending' && campaign.status !== 'pending';

      toast.success(
        needsReview
          ? 'Changes saved. Your campaign will be public once it has been reviewed.'
          : 'Campaign updated successfully!',
        { duration: needsReview ? 6000 : 4000 },
      );
      // The button stays off until the next page is there
      await navigate(`/campaigns/${updated.slug}`, { replace: true });
    } catch (err) {
      toast.error(err.message || 'Failed to update campaign.');
      setUnconfirmed(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (data) => {
    const needsReview =
      isCreator &&
      campaign.status === 'active' &&
      REVIEWED_FIELDS.some((field) => isChanged(data[field], campaign[field]));

    if (needsReview) {
      setUnconfirmed(data);
    } else {
      await save(data);
    }
  };

  if (isLoading) {
    return (
      <section className="create-campaign-page">
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner size="lg" />
        </div>
      </section>
    );
  }

  if (loadError) {
    return <EditMessage text={loadError} isError />;
  }

  if (!isCreator && user?.role !== 'admin') {
    return <EditMessage text="You can only edit your own campaigns." />;
  }

  const isLocked = isCreator && ['flagged', 'closed'].includes(campaign.status);
  if (isLocked && campaign.type !== 'fundraising') {
    return (
      <EditMessage
        text={
          campaign.status === 'flagged'
            ? 'This campaign is being reviewed by our moderators, so it cannot be edited right now.'
            : 'This campaign is closed, so it can no longer be edited.'
        }
      />
    );
  }

  return (
    <section className="create-campaign-page">
      {/* Header */}
      <div className="create-campaign-header">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <PenLine className="size-5 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Edit Campaign
          </h1>
          <p className="text-sm text-muted-foreground">
            {isLocked
              ? `This campaign is ${campaign.status}, so only its payout details can be changed.`
              : 'Update your campaign details. Type and goals cannot be changed.'}
          </p>
        </div>
      </div>

      {/* Payout details load warning */}
      {isPayoutUnknown && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 mb-4">
          <AlertCircle className="size-4 shrink-0 text-amber-800 dark:text-amber-400 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-amber-700 dark:text-amber-300">
            The saved payout details could not be loaded.{' '}
            {isLocked
              ? 'You can still enter new ones.'
              : 'Leave the fields empty to keep them, or enter new ones.'}
          </p>
        </div>
      )}

      <CampaignForm
        mode="edit"
        initialData={campaign}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        payoutOnly={isLocked}
        payoutUnknown={isPayoutUnknown}
        note={
          (isCreator && SAVE_NOTES[campaign.status]) ||
          'Your changes will be saved immediately.'
        }
      />

      {/* Confirm changes that take a live campaign offline */}
      <Dialog
        open={!!unconfirmed}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) setUnconfirmed(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send for review again?</DialogTitle>
            <DialogDescription>
              Your campaign is live. These changes have to be reviewed, so it
              will be hidden and won&apos;t accept contributions until a
              moderator approves it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setUnconfirmed(null)}
              disabled={isSubmitting}
            >
              Keep editing
            </Button>
            <Button
              size="sm"
              onClick={() => save(unconfirmed)}
              loading={isSubmitting}
            >
              Save and send for review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Shown instead of the form when there is nothing the user can edit. */
function EditMessage({ text, isError = false }) {
  const navigate = useNavigate();
  return (
    <section className="create-campaign-page">
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-center">
        <p
          className={`text-sm ${isError ? 'text-destructive' : 'text-muted-foreground'}`}
          role={isError ? 'alert' : undefined}
        >
          {text}
        </p>
        <button
          className="text-sm text-primary underline underline-offset-3"
          onClick={() => navigate(-1)}
        >
          Go back
        </button>
      </div>
    </section>
  );
}

export default EditCampaignPage;
