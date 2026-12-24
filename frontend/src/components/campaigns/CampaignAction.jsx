import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Heart, LogOut, Package, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getMyPledges } from '@/api/goodsDonations.api';
import { useParticipation } from '@/hooks/useParticipation';
import { getAvailable } from '@/utils/campaigns';
import { getAmountRemaining } from '@/utils/donations';
import { describeRows, readGive } from '@/utils/give';
import { asksFor, DRIVE, listNeeds } from '@/utils/needs';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { DonateDialog } from '@/components/campaigns/DonateDialog';
import { MyPledges } from '@/components/campaigns/MyPledges';
import { CampaignStats } from '@/components/campaigns/CampaignProgress';
import { PledgeDialog } from '@/components/campaigns/PledgeDialog';

const ACTIONS = {
  money: { label: 'Donate now', icon: Heart },
  goods: { label: 'Pledge goods', icon: Package },
  people: { label: 'Join campaign', icon: Users },
};

/** What the parts of a community drive are called. */
const PART_LABELS = { money: 'Money', goods: 'Goods', people: 'Volunteers' };

/**
 * Why nobody can take part in this campaign, whatever it asks for, as
 * { label, reason }. Or null when they can.
 */
function getBlock(campaign, user) {
  if (campaign.status === 'closed') {
    return {
      label: 'Campaign closed',
      reason: 'This campaign has ended. Thank you to everyone who took part.',
    };
  }
  if (campaign.status !== 'active') {
    return {
      label: 'Campaign not active',
      reason: 'This campaign is not live at the moment.',
    };
  }
  if (user && campaign.creator?._id === user._id) {
    return {
      label: 'You created this campaign',
      reason: asksFor(campaign, 'goods')
        ? 'Everyone who pledges is listed on this page.'
        : 'You can follow its progress on your dashboard.',
    };
  }
  return null;
}

/** The button, and below it why it can't be used or what to know about it. */
function ActionButton({ label, icon: Icon, reason, className = '', ...props }) {
  return (
    <>
      <Button size="lg" className={`detail-cta-button ${className}`} {...props}>
        {Icon && <Icon className="size-4" data-icon="inline-start" aria-hidden="true" />}
        {label}
      </Button>
      {reason && (
        <div className="detail-cta-disabled-reason">
          <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
          {reason}
        </div>
      )}
    </>
  );
}

/**
 * The sidebar of a campaign page: how far it is, and how to take part. A
 * community drive has both for each thing it asks for. What concerns the whole
 * campaign, such as that it has ended, is only said once, at the end.
 */
function CampaignActions({ campaign, setCampaign, onChange }) {
  const { user } = useAuth();
  const block = getBlock(campaign, user);

  if (campaign.type !== DRIVE) {
    const [need] = listNeeds(campaign);
    return (
      <>
        <CampaignStats campaign={campaign} need={need} />
        <CampaignAction
          campaign={campaign}
          need={need}
          block={block}
          setCampaign={setCampaign}
          onChange={onChange}
        />
      </>
    );
  }

  return (
    <>
      {listNeeds(campaign).map((need) => (
        <section key={need} className="detail-cta-part" aria-labelledby={`part-${need}`}>
          <h2 id={`part-${need}`} className="detail-cta-part-title">{PART_LABELS[need]}</h2>
          <CampaignStats campaign={campaign} need={need} />
          <CampaignAction
            campaign={campaign}
            need={need}
            block={block}
            isPart
            setCampaign={setCampaign}
            onChange={onChange}
          />
        </section>
      ))}
      {block && <ActionButton {...block} disabled />}
    </>
  );
}

/**
 * The button for one need of a campaign, and what it opens:
 *
 *   money   DonateDialog
 *   people  join or leave, see useParticipation
 *   goods   PledgeDialog, with the visitor's own pledges below
 *
 * Visitors who aren't logged in go to the login page and come back.
 *
 * A link with ?give= (see utils/give.js) opens the PledgeDialog by itself, with
 * these items filled in. Without a login, that happens after it.
 *
 * `block` is why nobody can take part. As a part of a drive, this leaves it to
 * CampaignActions to say so.
 */
function CampaignAction({ campaign, need, block, isPart = false, setCampaign, onChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false); // whether to leave for good
  const [pledges, setPledges] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialItems, setInitialItems] = useState([]);
  const isGoods = need === 'goods';
  const participation = useParticipation({
    campaign, isAsked: need === 'people', setCampaign, onChange,
  });
  const { hasJoined } = participation;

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
    } else if (need !== 'people') {
      setIsDialogOpen(true);
    } else if (hasJoined) {
      // There is no way back into a campaign that has ended
      if (campaign.status === 'active') participation.leave();
      else setIsAsking(true);
    } else {
      participation.join();
    }
  };

  /** What the button says, and why it may be disabled. Null for no button. */
  const getButton = () => {
    const { label, icon } = ACTIONS[need];
    const disabled = (text, reason) => ({ disabled: true, label: text, reason, icon });

    if (hasJoined) {
      return {
        label: 'Leave campaign',
        icon: LogOut,
        reason: campaign.status === 'closed' && !isPart ? block.reason : '',
      };
    }
    if (block) return isPart ? null : disabled(block.label, block.reason);

    if (need === 'money' && getAmountRemaining(campaign) === 0) {
      return disabled(
        'Goal reached',
        isPart
          ? 'Enough money was raised. Thank you!'
          : 'This campaign has received everything it asked for.',
      );
    }
    if (need === 'people') {
      if (
        campaign.participantGoal &&
        (campaign.participantCount ?? 0) >= campaign.participantGoal
      ) {
        return disabled(
          isPart ? 'All places are taken' : 'Campaign is full',
          'A place becomes free when someone leaves.',
        );
      }
    }
    if (isGoods) {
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
  const isBusy = participation.isSaving || participation.isChecking;

  const hasGive = searchParams.has('give');
  const canPledge = isGoods && button !== null && !button.disabled;
  const given = useMemo(
    () => (hasGive && canPledge ? readGive(searchParams, campaign) : []),
    [hasGive, canPledge, searchParams, campaign],
  );
  useEffect(() => {
    if (!isGoods || !hasGive || authLoading || !isAuthenticated) return;
    if (given.length > 0) {
      setInitialItems(given);
      setIsDialogOpen(true);
    }
    // Used up, so that a reload or Back doesn't open it again
    const others = new URLSearchParams(searchParams);
    others.delete('give');
    setSearchParams(others, { replace: true, preventScrollReset: true });
  }, [isGoods, hasGive, given, authLoading, isAuthenticated, searchParams, setSearchParams]);

  return (
    <>
      {button && (
        <ActionButton
          label={participation.isChecking ? 'Checking…' : button.label}
          icon={button.icon}
          reason={button.reason}
          className={hasJoined ? 'detail-cta-button--leave' : ''}
          onClick={handleClick}
          disabled={button.disabled || isBusy}
          loading={isBusy}
        />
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
      {need === 'money' && (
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

export { CampaignActions };
