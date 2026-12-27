import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Users } from 'lucide-react';
import { getMyParticipations, leaveCampaign } from '@/api/campaigns.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { CampaignLink } from '@/components/dashboard/CampaignLink';
import { Loaded, Row, Rows } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button, buttonVariants } from '@/components/ui/button';
import { StatusTag } from '@/components/ui/status-tag';
import { useList } from '@/hooks/useList';
import { useQuestion } from '@/hooks/useQuestion';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { focusNextTo } from '@/utils/focus';
import { formatDate } from '@/utils/format';
import { waitForDialog } from '@/utils/motion';

const loadParticipations = async () => (await getMyParticipations()).data?.participations ?? [];
const toRowId = ({ _id }) => `participation-${_id}`;

/** The campaigns somebody joined, with a way out of each. */
function ParticipationTab() {
  const participations = useList(loadParticipations);
  const question = useQuestion();
  const [isLeaving, setIsLeaving] = useState(false);
  const { campaign } = question.about ?? {};

  const handleLeave = async () => {
    const left = question.about;
    setIsLeaving(true);
    try {
      await leaveCampaign(left.campaign.slug);
      toast.success('You have left the campaign.');
      // The question closes first
      waitForDialog().then(() => {
        const row = document.getElementById(toRowId(left));
        if (row) focusNextTo(row);
        participations.change((list) => list.filter(({ _id }) => _id !== left._id));
      });
      return true;
    } catch (err) {
      toast.error(err?.message ?? 'Failed to leave campaign.');
      // Already left in another tab, or the campaign was removed
      if (err?.status === 409 || err?.status === 404) participations.reload();
      return false;
    } finally {
      setIsLeaving(false);
      question.close();
    }
  };

  return (
    <>
      <Loaded source={participations} failed="The campaigns you joined couldn't be loaded">
        {(list) => (list.length === 0 ? (
          <EmptyState
            icon={Users}
            title="You haven't joined any campaigns yet"
            action={
              <Link
                to="/campaigns?type=participation"
                className={buttonVariants({ variant: 'outline' })}
              >
                Find a campaign to join
              </Link>
            }
          >
            Campaigns that look for volunteers have a button to join.
          </EmptyState>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">
              {list.length} {list.length === 1 ? 'campaign' : 'campaigns'} joined
            </p>
            <Rows>
              {list.map((participation) => (
                <Participation
                  key={participation._id}
                  participation={participation}
                  onLeave={() => question.ask(participation)}
                />
              ))}
            </Rows>
          </>
        ))}
      </Loaded>

      <ConfirmDialog
        open={question.isOpen}
        onOpenChange={(open) => { if (!open) question.close(); }}
        title="Leave this campaign?"
        description={
          campaign?.status === 'active'
            ? 'You can join it again while it has free places.'
            : "It is not active, so you can't join it again at the moment."
        }
        subject={{ label: 'Campaign', name: campaign?.title }}
        confirmLabel="Leave campaign"
        cancelLabel="Stay"
        look="strong"
        loading={isLeaving}
        onConfirm={handleLeave}
      />
    </>
  );
}

function Participation({ participation, onLeave }) {
  const { campaign, createdAt } = participation;
  const status = campaign && (CAMPAIGN_STATUS[campaign.status] ?? CAMPAIGN_STATUS.pending);

  return (
    <Row
      id={toRowId(participation)}
      end={campaign && (
        <Button variant="outline" size="sm" onClick={onLeave}>
          Leave campaign
          <span className="sr-only">: {campaign.title}</span>
        </Button>
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="min-w-0"><CampaignLink campaign={campaign} /></h3>
        {status && <StatusTag tone={status.tone}>{status.label}</StatusTag>}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">Joined {formatDate(createdAt)}</p>
    </Row>
  );
}

export { ParticipationTab };
