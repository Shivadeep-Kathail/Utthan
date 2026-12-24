import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Pencil,
  Trash2,
  ExternalLink,
  Plus,
  Megaphone,
  SlidersHorizontal,
  AlertCircle,
  Package,
} from 'lucide-react';

import { getMyCampaigns, deleteCampaign } from '@/api/campaigns.api';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { formatDate, formatLabel } from '@/utils/format';
import { asksFor } from '@/utils/needs';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { ManageCampaignDialog } from '@/components/dashboard/ManageCampaignDialog';

/**
 * While a campaign is flagged or closed, its creator can only change its
 * payout details, which only campaigns that raise money have.
 */
function canEdit(campaign) {
  return (
    !['flagged', 'closed'].includes(campaign.status) ||
    asksFor(campaign, 'money')
  );
}

/**
 * MyCampaignsTab — lists all campaigns created by the current user.
 *
 * Shows campaigns of ALL statuses (pending, active, closed, flagged, rejected)
 * with status badges, cover image thumbnails, and Edit/Delete actions.
 * Used inside DashboardPage's tab structure.
 */
function MyCampaignsTab() {
  const [campaigns, setCampaigns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Manage campaign dialog state
  const [managed, setManaged] = useState(null); // { id, need } — what to show first
  const manageTarget = campaigns.find(({ _id }) => _id === managed?.id) ?? null;

  const fetchCampaigns = useCallback(async () => {
    try {
      setError(null);
      const res = await getMyCampaigns();
      setCampaigns(res.data.campaigns);
    } catch (err) {
      setError(err.message || 'Failed to load campaigns.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  /** After a change in the manage dialog, which stays open. */
  const refreshQuietly = async () => {
    try {
      const res = await getMyCampaigns();
      setCampaigns(res.data.campaigns);
    } catch {
      // What is on the screen is good enough
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteCampaign(deleteTarget.slug).catch((err) => {
        // Already deleted, in another tab for example
        if (err.code !== 'NOT_FOUND') throw err;
      });
      // Remove from local list immediately — no refetch needed
      setCampaigns((prev) =>
        prev.filter((c) => c.slug !== deleteTarget.slug),
      );
      toast.success(`"${deleteTarget.title}" has been deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete campaign.');
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-8">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={fetchCampaigns}>
          Try again
        </Button>
      </div>
    );
  }

  if (campaigns.length === 0) {
    return (
      <div className="my-campaigns-empty">
        <div className="my-campaigns-empty-icon">
          <Megaphone className="size-8 text-muted-foreground/50" aria-hidden="true" />
        </div>
        <p className="text-sm text-muted-foreground">
          You haven't created any campaigns yet.
        </p>
        <Link
          to="/create-campaign"
          className={buttonVariants({ size: 'sm' })}
        >
          <Plus className="size-4 mr-1" aria-hidden="true" />
          Create your first campaign
        </Link>
      </div>
    );
  }

  return (
    <>
      {/* Top bar */}
      <div className="my-campaigns-topbar">
        <p className="text-sm text-muted-foreground">
          {campaigns.length} campaign{campaigns.length !== 1 ? 's' : ''}
        </p>
        <Link
          to="/create-campaign"
          className={buttonVariants({ size: 'sm' })}
        >
          <Plus className="size-4 mr-1" data-icon="inline-start" aria-hidden="true" />
          New Campaign
        </Link>
      </div>

      {/* Campaign list */}
      <div className="my-campaigns-list">
        {campaigns.map((campaign) => {
          const statusCfg = CAMPAIGN_STATUS[campaign.status] || CAMPAIGN_STATUS.pending;

          return (
            <article key={campaign._id} className="my-campaigns-item">
              {/* Cover image thumbnail */}
              <div className="my-campaigns-item-img">
                {campaign.coverImage ? (
                  <CampaignImage address={campaign.coverImage} alt="" loading="lazy" />
                ) : (
                  <div className="my-campaigns-item-img-placeholder">
                    <Megaphone className="size-5 text-muted-foreground/40" aria-hidden="true" />
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="my-campaigns-item-info">
                <div className="my-campaigns-item-header">
                  <h3 className="my-campaigns-item-title">
                    <Link to={`/campaigns/${campaign.slug}`}>
                      {campaign.title}
                    </Link>
                  </h3>
                  <span className={`my-campaigns-status ${statusCfg.className}`}>
                    {statusCfg.label}
                  </span>
                </div>
                <div className="my-campaigns-item-meta">
                  <span>{formatLabel(campaign.category)}</span>
                  <span className="my-campaigns-item-meta-sep">·</span>
                  <span>{formatDate(campaign.createdAt)}</span>
                </div>

                {/* Why a moderator rejected or flagged it */}
                {['rejected', 'flagged'].includes(campaign.status) && (
                  <div className="mt-1.5 text-xs break-words text-muted-foreground">
                    {campaign.moderationReason && (
                      <p>
                        <span className="font-medium text-foreground">Reason: </span>
                        {campaign.moderationReason}
                      </p>
                    )}
                    {campaign.status === 'rejected' ? (
                      <Link
                        to={`/campaigns/${campaign.slug}/edit`}
                        className="font-medium text-primary underline underline-offset-2"
                      >
                        Edit and resubmit
                      </Link>
                    ) : (
                      <p>Hidden from the public while our moderators review it.</p>
                    )}
                  </div>
                )}

                {campaign.openPledges > 0 && (
                  <button
                    type="button"
                    className="my-campaigns-item-pledges"
                    onClick={() => setManaged({ id: campaign._id, need: 'goods' })}
                  >
                    <Package className="size-3.5 shrink-0" aria-hidden="true" />
                    {campaign.openPledges} pledge{campaign.openPledges !== 1 ? 's' : ''} to collect
                    <span className="sr-only"> for {campaign.title}</span>
                  </button>
                )}

                {/* Payout details nudge, when it raises money */}
                {campaign.hasPayoutDetails === false && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-400">
                    <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Payout details missing —</span>
                    <Link
                      to={`/campaigns/${campaign.slug}/edit`}
                      className="font-medium underline underline-offset-2"
                    >
                      Add payout details
                    </Link>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="my-campaigns-item-actions">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs font-medium"
                  aria-label={`Manage ${campaign.title}`}
                  onClick={() => setManaged({ id: campaign._id })}
                >
                  <SlidersHorizontal className="size-3.5 mr-1.5" />
                  Manage
                </Button>
                <Link
                  to={`/campaigns/${campaign.slug}`}
                  aria-label={`View ${campaign.title}`}
                  className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                </Link>
                {canEdit(campaign) && (
                  <Link
                    to={`/campaigns/${campaign.slug}/edit`}
                    aria-label={`Edit ${campaign.title}`}
                    className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </Link>
                )}
                <Button
                  variant="destructive"
                  size="icon-sm"
                  aria-label={`Delete ${campaign.title}`}
                  onClick={() => setDeleteTarget(campaign)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      {/* ── Delete confirmation dialog ── */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        isBusy={isDeleting}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Campaign</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <strong>"{deleteTarget?.title}"</strong>? This action cannot
              be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteConfirm}
              loading={isDeleting}
            >
              Yes, delete campaign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Manage campaign dialog ── */}
      <ManageCampaignDialog
        campaign={manageTarget}
        firstNeed={managed?.need}
        open={!!manageTarget}
        onOpenChange={(open) => {
          if (!open) setManaged(null);
        }}
        onChange={refreshQuietly}
      />
    </>
  );
}

export { MyCampaignsTab };
