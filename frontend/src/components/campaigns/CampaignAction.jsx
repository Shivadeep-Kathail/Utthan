import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Heart, LogOut, Package, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getMyPledges } from '@/api/goodsDonations.api';
import { useParticipation } from '@/hooks/useParticipation';
import { getAvailable } from '@/utils/campaigns';
import { getAmountRemaining } from '@/utils/donations';
import { describeRows, readGive } from '@/utils/give';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { DonateDialog } from '@/components/campaigns/DonateDialog';
import { MyPledges } from '@/components/campaigns/MyPledges';
import { PledgeDialog } from '@/components/campaigns/PledgeDialog';

const ACTIONS = {
  fundraising: { label: 'Donate now', icon: Heart },
  participation: { label: 'Join campaign', icon: Users },
  'goods-donation': { label: 'Pledge goods', icon: Package },
};

/**
 * The main button of a campaign page, and what it opens:
 *
 *   fundraising     DonateDialog
 *   participation   join or leave, see useParticipation
 *   goods-donation  PledgeDialog, with the visitor's own pledges below
 *
 * Visitors who aren't logged in go to the login page and come back.
 *
 * A link with ?give= (see utils/give.js) opens the PledgeDialog by itself, with
 * these items filled in. Without a login, that happens after it.
 */
function CampaignAction({ campaign, setCampaign, onChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false); // whether to leave for good
  const [pledges, setPledges] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialItems, setInitialItems] = useState([]);
  const participation = useParticipation({ campaign, setCampaign, onChange });
  const { hasJoined } = participation;

  const isGoods = campaign.type === 'goods-donation';

  const loadPledges = useCallback(async () => {
    if (!isAuthenticated || !isGoods) return;
    try {
      const res = await getMyPledges();
      // The campaign of a pledge is null when it was erased
      setPledges(
        (res.data?.donations ?? []).filter(
          (pledge) => pledge.campaign?._id === campaign._id,
        ),
      );
    } catch {
      // The page works without them, and the dashboard lists them too
    }
  }, [isAuthenticated, isGoods, campaign._id]);

  useEffect(() => {
    loadPledges();
  }, [loadPledges]);

  const handlePledgeChange = () => {
    setInitialItems([]);
    onChange();
    loadPledges();
  };

  const handleClick = () => {
    if (authLoading) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
    } else if (campaign.type !== 'participation') {
      setIsDialogOpen(true);
    } else if (hasJoined) {
      // There is no way back into a campaign that has ended
      if (campaign.status === 'active') participation.leave();
      else setIsAsking(true);
    } else {
      participation.join();
    }
  };

  /** What the button says, and why it may be disabled. */
  const getButton = () => {
    const { label, icon } = ACTIONS[campaign.type] ?? ACTIONS.fundraising;
    const disabled = (text, reason) => ({ disabled: true, label: text, reason, icon });

    const ended = 'This campaign has ended. Thank you to everyone who took part.';
    if (hasJoined) {
      return {
        label: 'Leave campaign',
        icon: LogOut,
        reason: campaign.status === 'closed' ? ended : '',
      };
    }
    if (campaign.status === 'closed') return disabled('Campaign closed', ended);
    if (campaign.status !== 'active') {
      return disabled('Campaign not active', 'This campaign is not live at the moment.');
    }
    if (user && campaign.creator?._id === user._id) {
      return disabled(
        'You created this campaign',
        isGoods
          ? 'Everyone who pledges is listed on this page.'
          : 'You can follow its progress on your dashboard.',
      );
    }

    if (campaign.type === 'fundraising' && getAmountRemaining(campaign) === 0) {
      return disabled('Goal reached', 'This campaign has received everything it asked for.');
    }
    if (campaign.type === 'participation') {
      if (
        campaign.participantGoal &&
        (campaign.participantCount ?? 0) >= campaign.participantGoal
      ) {
        return disabled('Campaign is full', 'A place becomes free when someone leaves.');
      }
    }
    if (campaign.type === 'goods-donation') {
      const items = campaign.items ?? [];
      if (items.every((item) => (item.received ?? 0) >= item.needed)) {
        return disabled('All items fulfilled', 'All needed items have been received.');
      }
      if (items.every((item) => getAvailable(item) === 0)) {
        return disabled('Everything is pledged', 'All items have been pledged and are waiting to be collected.');
      }
    }
    return { label, icon };
  };

  const button = getButton();
  const Icon = button.icon;
  const isBusy = participation.isSaving || participation.isChecking;

  const hasGive = searchParams.has('give');
  const canPledge = isGoods && !button.disabled;
  const given = useMemo(
    () => (hasGive && canPledge ? readGive(searchParams, campaign) : []),
    [hasGive, canPledge, searchParams, campaign],
  );
  useEffect(() => {
    if (!hasGive || authLoading || !isAuthenticated) return;
    if (given.length > 0) {
      setInitialItems(given);
      setIsDialogOpen(true);
    }
    // Used up, so that a reload or Back doesn't open it again
    const others = new URLSearchParams(searchParams);
    others.delete('give');
    setSearchParams(others, { replace: true, preventScrollReset: true });
  }, [hasGive, given, authLoading, isAuthenticated, searchParams, setSearchParams]);

  return (
    <>
      <Button
        size="lg"
        className={`detail-cta-button ${hasJoined ? 'detail-cta-button--leave' : ''}`}
        onClick={handleClick}
        disabled={button.disabled || isBusy}
        loading={isBusy}
      >
        <Icon className="size-4" data-icon="inline-start" aria-hidden="true" />
        {participation.isChecking ? 'Checking…' : button.label}
      </Button>
      {button.reason && (
        <div className="detail-cta-disabled-reason">
          <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
          {button.reason}
        </div>
      )}

      {given.length > 0 && !authLoading && !isAuthenticated && (
        <p className="detail-cta-disabled-reason">
          Log in to pledge {describeRows(given)}. You will come back here.
        </p>
      )}

      {isGoods && isAuthenticated && (
        <MyPledges pledges={pledges} onChange={handlePledgeChange} />
      )}

      {isAsking && (
        <ConfirmDialog
          open
          onOpenChange={setIsAsking}
          title="Leave this campaign?"
          description="It is not active, so you can't join it again."
          subject={{ label: 'Campaign', name: campaign.title }}
          confirmLabel="Leave campaign"
          cancelLabel="Stay"
          destructive
          onConfirm={() => {
            setIsAsking(false);
            participation.leave();
          }}
        />
      )}
      {campaign.type === 'fundraising' && (
        <DonateDialog
          campaign={campaign}
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          onChange={onChange}
        />
      )}
      {isGoods && (
        <PledgeDialog
          campaign={campaign}
          initialItems={initialItems}
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          onChange={handlePledgeChange}
        />
      )}
    </>
  );
}

export { CampaignAction };
