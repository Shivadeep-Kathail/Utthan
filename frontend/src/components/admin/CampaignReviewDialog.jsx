import { useState, useEffect } from 'react';
import { MapPin, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ACTIONS, getValidActions, isOwn } from '@/components/admin/campaignActions';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { StatusTag } from '@/components/ui/status-tag';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { formatCurrency, formatDateTime, formatLabel } from '@/utils/format';
import { asksFor, listNeeds } from '@/utils/needs';
import { withUnit } from '@/utils/units';
import { getAdminCampaign } from '@/api/admin.api';
import { getPayoutDetails } from '@/api/campaigns.api';

/** The goals of everything the campaign asks for, and how far it is */
function Goals({ campaign }) {
  return listNeeds(campaign).map((need) => {
    const Goal = GOALS[need];
    return <Goal key={need} campaign={campaign} />;
  });
}

const GOALS = { money: MoneyGoal, goods: GoodsGoal, people: PeopleGoal };

function MoneyGoal({ campaign }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Goal" value={formatCurrency(campaign.amountNeeded ?? 0)} />
      <Field label="Raised" value={formatCurrency(campaign.amountRaised ?? 0)} />
    </div>
  );
}

function PeopleGoal({ campaign }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Goal" value={`${campaign.participantGoal ?? 0} participants`} />
      <Field label="Joined" value={`${campaign.participantCount ?? 0} participants`} />
    </div>
  );
}

function GoodsGoal({ campaign }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Items</p>
      <div className="rounded-md border border-border">
        {(campaign.items ?? []).map((item, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm border-b border-border last:border-b-0"
          >
            <span className="min-w-0">{item.name}</span>
            <span className="shrink-0 text-muted-foreground">
              {item.received} / {withUnit(item.needed, item.unit)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Label-value pair */
function Field({ label, value }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className="text-sm text-foreground">{value}</p>
    </div>
  );
}

/** What each history entry says */
const HISTORY_LABELS = {
  approve: 'Approved',
  reject: 'Rejected',
  flag: 'Flagged',
  reinstate: 'Reinstated',
  close: 'Closed',
  delete: 'Deleted',
  restore: 'Restored',
  edit: 'Edited',
  resubmit: 'Edited and resubmitted',
};

/** What the fields of a campaign are called there */
const FIELD_LABELS = {
  title: 'title',
  description: 'description',
  category: 'category',
  tags: 'tags',
  coverImage: 'cover image',
  images: 'gallery',
  location: 'location',
  payoutDetails: 'payout details',
};

/** Who changed the campaign's status, when and why. Newest first. */
function History({ entries }) {
  if (!entries?.length) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
        History
      </p>
      <ol className="space-y-2 rounded-md border border-border p-3">
        {[...entries].reverse().map((entry, i) => (
          <li key={i} className="text-sm">
            <p>
              <span className="font-medium">
                {HISTORY_LABELS[entry.action] ?? entry.action}
              </span>{' '}
              <span className="text-muted-foreground">
                by {entry.by?.name ?? 'a deleted user'} · {formatDateTime(entry.at)}
              </span>
            </p>
            {entry.changed?.length > 0 && (
              <p className="text-muted-foreground">
                Changed:{' '}
                {entry.changed.map((field) => FIELD_LABELS[field] ?? field).join(', ')}
              </p>
            )}
            {entry.reason && (
              <p className="break-words whitespace-pre-wrap text-muted-foreground">
                {entry.reason}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Campaign review dialog — the full campaign, its history, and the actions
 * a moderator can take on it.
 *
 * It loads a fresh copy when opened, so what is reviewed is what gets
 * approved: the backend refuses the approval if the creator edits it meanwhile.
 *
 * When it raises money, admins also see the payout details. Moderators
 * don't have access to them. They are never logged or cached.
 */
function CampaignReviewDialog({ campaignId, user, onClose, onAction }) {
  const [campaign, setCampaign] = useState(null);
  const [error, setError] = useState(null);
  const [payout, setPayout] = useState({ loading: true });

  const isAdmin = user?.role === 'admin';
  const raisesMoney = campaign !== null && asksFor(campaign, 'money');

  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        const res = await getAdminCampaign(campaignId);
        if (ignore) return;
        const loaded = res.data.campaign;
        setCampaign(loaded);
        if (!isAdmin || !asksFor(loaded, 'money')) return;

        try {
          const payoutRes = await getPayoutDetails(loaded.slug);
          if (!ignore) setPayout({ details: payoutRes.data.payoutDetails });
        } catch {
          if (!ignore) setPayout({ error: true });
        }
      } catch (err) {
        if (!ignore) setError(err);
      }
    }

    load();
    return () => { ignore = true; };
  }, [campaignId, isAdmin]);

  const badge = CAMPAIGN_STATUS[campaign?.status] ?? CAMPAIGN_STATUS.pending;
  const payoutDetails = payout.details;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Campaign Review</DialogTitle>
          <DialogDescription>
            Check the details before you decide.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p className="py-6 text-center text-sm text-destructive" role="alert">
            {error.message}
          </p>
        )}
        {!campaign && !error && (
          <div className="flex justify-center py-10">
            <Spinner size="lg" />
          </div>
        )}
        {campaign && (
          <div className="min-w-0 space-y-4">
            {/* Cover image */}
            {campaign.coverImage && (
              <div className="relative aspect-video overflow-hidden rounded-lg bg-muted">
                <CampaignImage
                  address={campaign.coverImage}
                  alt={campaign.title}
                  className="size-full object-cover"
                />
              </div>
            )}

            {/* Title + meta */}
            <div className="space-y-2">
              <h3 className="text-lg font-semibold break-words text-foreground">{campaign.title}</h3>
              <div className="flex flex-wrap gap-2">
                <StatusTag tone={badge.tone}>{badge.label}</StatusTag>
                {campaign.isDeleted && <StatusTag tone="error">Deleted</StatusTag>}
                <Badge variant="outline">{formatLabel(campaign.type)}</Badge>
                <Badge variant="outline">{formatLabel(campaign.category)}</Badge>
                {campaign.tags?.map((tag) => (
                  <Badge key={tag} variant="secondary">#{tag}</Badge>
                ))}
              </div>
            </div>

            {/* Creator */}
            <div className="space-y-1">
              <Field
                label="Creator"
                value={`${campaign.creator?.name || '—'} (${campaign.creator?.email || '—'})`}
              />
              {campaign.creator?.isDeleted && (
                <StatusTag tone="error">Account deactivated</StatusTag>
              )}
              {campaign.creator?.isDeleted && ['pending', 'flagged'].includes(campaign.status) && (
                <p className="text-sm text-muted-foreground">
                  This campaign can&apos;t go live until an admin recovers the account.
                </p>
              )}
              {isOwn(campaign, user) && ['pending', 'flagged'].includes(campaign.status) && (
                <p className="text-sm text-muted-foreground">
                  This is your own campaign, so another moderator or admin has
                  to {campaign.status === 'pending' ? 'approve' : 'reinstate'} it.
                </p>
              )}
            </div>

            {/* Description */}
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Description</p>
              <p className="text-sm break-words text-foreground whitespace-pre-wrap">{campaign.description}</p>
            </div>

            {/* Location */}
            {campaign.location?.address && (
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm text-foreground">{campaign.location.address}</p>
                  {campaign.location.description && (
                    <p className="text-xs text-muted-foreground">{campaign.location.description}</p>
                  )}
                </div>
              </div>
            )}

            {/* Dates */}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Created" value={formatDateTime(campaign.createdAt)} />
              <Field label="Updated" value={formatDateTime(campaign.updatedAt)} />
            </div>

            <Goals campaign={campaign} />

            {/* Additional images */}
            {campaign.images?.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                  Additional Images ({campaign.images.length})
                </p>
                <div className="flex gap-2 overflow-x-auto">
                  {campaign.images.map((url, i) => (
                    <CampaignImage
                      key={i}
                      address={url}
                      alt={`Additional image ${i + 1}`}
                      className="size-20 shrink-0 rounded-md object-cover bg-muted"
                    />
                  ))}
                </div>
              </div>
            )}

            <History entries={campaign.moderationHistory} />

            {/* Payout details — admin only, when it raises money */}
            {raisesMoney && isAdmin && (
              <div className="rounded-md border border-border p-3 space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Payout Details (Admin Only)
                </p>
                {payout.loading ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    Loading payout details…
                  </div>
                ) : payout.error ? (
                  <p className="text-sm text-muted-foreground">
                    Unable to load payout details.
                  </p>
                ) : payoutDetails ? (
                  <div className="space-y-1 text-sm">
                    <p>
                      <span className="text-muted-foreground">Method: </span>
                      <span className="font-medium">{payoutDetails.method?.toUpperCase()}</span>
                    </p>
                    {payoutDetails.method === 'upi' && payoutDetails.upiId && (
                      <p>
                        <span className="text-muted-foreground">UPI ID: </span>
                        <span className="font-medium">{payoutDetails.upiId}</span>
                      </p>
                    )}
                    {payoutDetails.method === 'bank' && (
                      <>
                        {payoutDetails.accountHolderName && (
                          <p>
                            <span className="text-muted-foreground">Account Holder: </span>
                            <span className="font-medium">{payoutDetails.accountHolderName}</span>
                          </p>
                        )}
                        {payoutDetails.accountNumber && (
                          <p>
                            <span className="text-muted-foreground">Account Number: </span>
                            <span className="font-medium">{payoutDetails.accountNumber}</span>
                          </p>
                        )}
                        {payoutDetails.ifsc && (
                          <p>
                            <span className="text-muted-foreground">IFSC: </span>
                            <span className="font-medium">{payoutDetails.ifsc}</span>
                          </p>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No payout details available.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter className="sticky -bottom-5 flex-row flex-wrap justify-end bg-popover">
          {campaign &&
            getValidActions(campaign, user).map((name) => (
              <Button
                key={name}
                variant={ACTIONS[name].look ? 'outline' : 'default'}
                onClick={() => onAction(campaign, name)}
              >
                {ACTIONS[name].label}
              </Button>
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CampaignReviewDialog };
