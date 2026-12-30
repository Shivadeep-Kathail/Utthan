import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { getCampaignDonations, getParticipants } from '@/api/campaigns.api';
import { CampaignPledges } from '@/components/campaigns/CampaignPledges';
import { EndCampaign } from '@/components/campaigns/EndCampaign';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Loaded, Row, Rows } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Notice } from '@/components/feedback/Notice';
import { buttonVariants } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SidePanelContent } from '@/components/ui/side-panel';
import { StatusTag } from '@/components/ui/status-tag';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCampaignList } from '@/hooks/useCampaignList';
import { useLostFocus } from '@/hooks/useLostFocus';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { getDonationStatus } from '@/utils/donations';
import { formatCurrency, formatDate, formatLabel } from '@/utils/format';
import { listNeeds } from '@/utils/needs';
import { getReference } from '@/utils/reference';

/**
 * Everyone who joined a campaign. This list is the proof, and not an event pass
 * that somebody has printed: it can be outdated. So each name has the reference
 * that is on their pass.
 */
function Participants({ campaign }) {
  const participants = useCampaignList(getParticipants, 'participants', campaign);
  const goal = campaign.participantGoal;

  return (
    <Loaded source={participants} failed="The volunteers couldn't be loaded">
      {(list) => (list.length === 0 ? (
        <EmptyState icon={Users} title="No volunteers yet">
          Everyone who joins is listed here.
        </EmptyState>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-semibold">{list.length}</span>
            {goal ? ` of ${goal} places taken` : ' joined'}
          </p>
          <p className="mb-3 text-sm text-muted-foreground">
            An event pass is only valid when its reference is next to the name here.
          </p>
          <Rows>
            {list.map(({ _id, participant, createdAt }) => (
              <Row
                key={_id}
                isShort
                end={
                  <p className="text-right text-xs text-muted-foreground max-[20rem]:text-left">
                    Reference{' '}
                    <span className="block text-sm font-semibold whitespace-nowrap text-foreground">
                      {getReference(_id)}
                    </span>
                  </p>
                }
              >
                <p className="font-semibold [overflow-wrap:anywhere]">
                  {participant?.name || 'Anonymous participant'}
                </p>
                <p className="text-xs text-muted-foreground">Joined {formatDate(createdAt)}</p>
              </Row>
            ))}
          </Rows>
        </>
      ))}
    </Loaded>
  );
}

/** Every donation to a campaign, also those that weren't paid. */
function Donations({ campaign }) {
  const donations = useCampaignList(getCampaignDonations, 'donations', campaign);

  return (
    <Loaded source={donations} failed="The donations couldn't be loaded">
      {(list) => {
        if (list.length === 0) {
          return (
            <EmptyState icon={TYPE_ICONS.fundraising} title="No donations yet">
              Every donation is listed here, with who gave it.
            </EmptyState>
          );
        }
        // Only payments that were confirmed count
        const paid = list.filter(({ status }) => status === 'captured');
        const total = paid.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
        return (
          <>
            <p className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span>
                <span className="font-semibold">{formatCurrency(total)}</span>
                {` received of ${formatCurrency(campaign.amountNeeded ?? 0)}`}
              </span>
              <span className="text-muted-foreground">
                {paid.length} {paid.length === 1 ? 'donation' : 'donations'}
              </span>
            </p>
            <Rows>
              {list.map((donation) => {
                const { label, tone } = getDonationStatus(donation);
                return (
                  <Row
                    key={donation._id}
                    isShort
                    end={
                      <div className="flex flex-col items-end gap-1 max-[20rem]:items-start sm:flex-row sm:items-center sm:gap-4">
                        <span className="font-semibold">{formatCurrency(donation.amount)}</span>
                        <StatusTag tone={tone}>{label}</StatusTag>
                      </div>
                    }
                  >
                    <p className="font-semibold [overflow-wrap:anywhere]">
                      {donation.donor?.name || 'Anonymous donor'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(donation.paidAt ?? donation.createdAt)}
                    </p>
                  </Row>
                );
              })}
            </Rows>
          </>
        );
      }}
    </Loaded>
  );
}

const PART_LABELS = { money: 'Donations', goods: 'Pledges', people: 'Volunteers' };

/** What came in for one thing the campaign asks for. */
function Part({ campaign, need, onChange }) {
  if (need === 'goods') return <CampaignPledges campaign={campaign} onChange={onChange} />;
  if (need === 'people') return <Participants campaign={campaign} />;
  return <Donations campaign={campaign} />;
}

/**
 * Where creators follow and run one campaign: what came in, and a button to end
 * it. A community drive has a tab for each thing it asks for.
 *
 * - campaign:   from their own list, or undefined before one was chosen
 * - firstNeed:  which tab to show first
 * - onChange:   the campaigns should be loaded again
 * - finalFocus: see Dialog
 */
function ManagePanel({ campaign, firstNeed, open, onOpenChange, onChange, finalFocus }) {
  return (
    <Dialog open={open && Boolean(campaign)} onOpenChange={onOpenChange}>
      {campaign && (
        <Content
          key={campaign._id}
          campaign={campaign}
          firstNeed={firstNeed}
          onChange={onChange}
          finalFocus={finalFocus}
        />
      )}
    </Dialog>
  );
}

function Content({ campaign, firstNeed, onChange, finalFocus }) {
  const { type, status, title, slug, hasPayoutDetails } = campaign;
  const TypeIcon = TYPE_ICONS[type];
  const { label, tone } = CAMPAIGN_STATUS[status] ?? CAMPAIGN_STATUS.pending;
  const needs = listNeeds(campaign);

  // "End campaign" goes when it was used
  const box = useRef(null);
  useLostFocus(box, status !== 'active');

  return (
    <SidePanelContent
      finalFocus={finalFocus}
      title={<><span className="sr-only">Manage: </span>{title}</>}
      above={
        <p className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            {TypeIcon && <TypeIcon className="size-4 shrink-0" aria-hidden="true" />}
            {formatLabel(type)}
          </span>
          <StatusTag tone={tone}>{label}</StatusTag>
        </p>
      }
    >
      <div ref={box} tabIndex={-1} className="space-y-5 rounded-xl">
        <div className="flex flex-wrap gap-2">
          <Link to={`/campaigns/${slug}`} className={buttonVariants({ variant: 'outline' })}>
            View campaign
          </Link>
          <EndCampaign campaign={campaign} onEnded={onChange} />
        </div>

        {hasPayoutDetails === false && (
          <Notice
            look="warning"
            title="Payout details missing"
            action={
              <Link
                to={`/campaigns/${slug}/edit`}
                className={buttonVariants({ variant: 'outline' })}
              >
                Add payout details
              </Link>
            }
          >
            We need them to send you the funds raised.
          </Notice>
        )}

        {needs.length === 1 ? (
          <section aria-labelledby="manage-part">
            <h3 id="manage-part" className="mb-2 text-lg font-semibold">
              {PART_LABELS[needs[0]]}
            </h3>
            <Part campaign={campaign} need={needs[0]} onChange={onChange} />
          </section>
        ) : (
          <Tabs defaultValue={firstNeed ?? needs[0]}>
            <TabsList>
              {needs.map((need) => (
                <TabsTrigger key={need} value={need}>{PART_LABELS[need]}</TabsTrigger>
              ))}
            </TabsList>
            {needs.map((need) => (
              <TabsContent key={need} value={need}>
                <Part campaign={campaign} need={need} onChange={onChange} />
              </TabsContent>
            ))}
          </Tabs>
        )}
      </div>
    </SidePanelContent>
  );
}

export { ManagePanel };
