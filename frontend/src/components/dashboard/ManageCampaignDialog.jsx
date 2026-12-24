import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package, Users, Heart, HeartHandshake, User, AlertCircle, RefreshCw,
} from 'lucide-react';

import { getParticipants, getCampaignDonations } from '@/api/campaigns.api';
import { CampaignPledges } from '@/components/campaigns/CampaignPledges';
import { EndCampaign } from '@/components/campaigns/EndCampaign';
import { getDonationStatus } from '@/utils/donations';
import { formatCurrency, formatDate, formatLabel } from '@/utils/format';
import { DRIVE, listNeeds } from '@/utils/needs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/* ── Participation Management View ─────────────────────────────── */

function ManageParticipants({ campaign }) {
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchParticipants = useCallback(async () => {
    if (!campaign?.slug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getParticipants(campaign.slug);
      setParticipants(res.data?.participants ?? []);
    } catch (err) {
      setError(err?.message ?? 'Failed to load participants.');
    } finally {
      setLoading(false);
    }
  }, [campaign?.slug]);

  useEffect(() => {
    fetchParticipants();
  }, [fetchParticipants]);

  if (loading) {
    return (
      <div className="space-y-2 py-2">
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="manage-empty-state">
        <AlertCircle className="size-8 text-destructive" aria-hidden="true" />
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={fetchParticipants}>
          <RefreshCw className="size-3.5 mr-1" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  if (participants.length === 0) {
    return (
      <div className="manage-empty-state">
        <Users className="size-8 text-muted-foreground/50" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          No participants have joined this campaign yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary stats */}
      <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        <span>
          <strong>{participants.length}</strong> volunteer
          {participants.length !== 1 ? 's' : ''} joined
        </span>
        {campaign.participantGoal && (
          <span>
            Goal: <strong>{campaign.participantGoal}</strong>
          </span>
        )}
      </div>

      {/* Participants list */}
      <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
        {participants.map((item) => {
          const participantName =
            item.participant?.name || 'Anonymous participant';

          return (
            <div
              key={item._id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    {participantName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Joined {formatDate(item.createdAt)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Fundraising Donations Management View ─────────────────────── */

function ManageDonations({ campaign }) {
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchDonations = useCallback(async () => {
    if (!campaign?.slug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getCampaignDonations(campaign.slug);
      setDonations(res.data?.donations ?? []);
    } catch (err) {
      setError(err?.message ?? 'Failed to load donations.');
    } finally {
      setLoading(false);
    }
  }, [campaign?.slug]);

  useEffect(() => {
    fetchDonations();
  }, [fetchDonations]);

  if (loading) {
    return (
      <div className="space-y-2 py-2">
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="manage-empty-state">
        <AlertCircle className="size-8 text-destructive" aria-hidden="true" />
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={fetchDonations}>
          <RefreshCw className="size-3.5 mr-1" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  if (donations.length === 0) {
    return (
      <div className="manage-empty-state">
        <Heart className="size-8 text-muted-foreground/50" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          No donations have been received for this campaign yet.
        </p>
      </div>
    );
  }

  // Summary computed strictly from captured donations
  const captured = donations.filter((d) => d.status === 'captured');
  const totalCaptured = captured.reduce((sum, d) => sum + (d.amount ?? 0), 0);

  return (
    <div className="space-y-4">
      {/* Summary stats */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        <span>
          Total received:{' '}
          <strong className="text-foreground text-sm font-bold">
            {formatCurrency(totalCaptured)}
          </strong>
        </span>
        <span>
          {captured.length} donation{captured.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Donations list */}
      <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
        {donations.map((donation) => {
          const statusCfg = getDonationStatus(donation);
          const donorName = donation.donor?.name || 'Anonymous donor';

          return (
            <div
              key={donation._id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    {donorName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(donation.paidAt || donation.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-semibold text-foreground">
                  {formatCurrency(donation.amount)}
                </span>
                <span className={`donations-status ${statusCfg.className}`}>
                  {statusCfg.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Main Manage Campaign Dialog ───────────────────────────────── */

const TYPE_ICONS = {
  fundraising: Heart,
  participation: Users,
  'goods-donation': Package,
  [DRIVE]: HeartHandshake,
};

const PART_LABELS = { money: 'Donations', goods: 'Pledges', people: 'Volunteers' };

/** What came in for one thing the campaign asks for. */
function ManagePart({ campaign, need, onChange }) {
  if (need === 'goods') return <CampaignPledges campaign={campaign} onChange={onChange} />;
  if (need === 'people') return <ManageParticipants campaign={campaign} />;
  return <ManageDonations campaign={campaign} />;
}

/**
 * What came in for a campaign, and a button to end it. A community drive has a
 * tab for each thing it asks for, and `firstNeed` is the one shown first.
 *
 * `onChange` is called when the campaigns should be loaded again.
 */
function ManageCampaignDialog({ campaign, firstNeed, open, onOpenChange, onChange }) {
  if (!campaign) return null;

  const TypeIcon = TYPE_ICONS[campaign.type];
  const needs = listNeeds(campaign);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-hidden flex flex-col p-6">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-primary">
            <TypeIcon className="size-3.5" aria-hidden="true" />
            <span>{formatLabel(campaign.type)} Management</span>
          </div>
          <DialogTitle className="text-lg font-bold truncate">
            Manage: {campaign.title}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            View activity, donations, and take creator management actions.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2 flex-1 overflow-y-auto">
          {/* Payout details warning, when it raises money */}
          {campaign.hasPayoutDetails === false && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 mb-3">
              <AlertCircle className="size-4 shrink-0 text-amber-800 dark:text-amber-400 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-amber-700 dark:text-amber-300">
                <p className="font-medium">Payout details not set</p>
                <p className="mt-0.5">
                  Add payout details so we can send you the funds raised.{' '}
                  <Link
                    to={`/campaigns/${campaign.slug}/edit`}
                    className="font-medium underline underline-offset-2"
                  >
                    Edit campaign
                  </Link>
                </p>
              </div>
            </div>
          )}

          {needs.length === 1 ? (
            <ManagePart campaign={campaign} need={needs[0]} onChange={onChange} />
          ) : (
            <Tabs key={campaign._id} defaultValue={firstNeed ?? needs[0]}>
              <TabsList>
                {needs.map((need) => (
                  <TabsTrigger key={need} value={need} className="px-2.5">
                    {PART_LABELS[need]}
                  </TabsTrigger>
                ))}
              </TabsList>
              {needs.map((need) => (
                <TabsContent key={need} value={need}>
                  <ManagePart campaign={campaign} need={need} onChange={onChange} />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </div>

        {campaign.status === 'active' && (
          // This dialog has more room at its edges than others
          <DialogFooter className="-mx-6 -mb-6 px-6">
            <EndCampaign campaign={campaign} onEnded={onChange} />
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export { ManageCampaignDialog };
