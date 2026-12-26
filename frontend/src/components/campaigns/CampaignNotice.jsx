import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useModerationReason } from '@/hooks/useModerationReason';
import { isNeedComplete } from '@/utils/campaigns';
import { asksFor, listNeeds } from '@/utils/needs';
import { EndCampaign } from '@/components/campaigns/EndCampaign';
import { Notice } from '@/components/feedback/Notice';
import { buttonVariants } from '@/components/ui/button';

const canSee = (isCreator) =>
  `Only ${isCreator ? 'you' : 'the organiser'} and the moderators can see this campaign.`;

/** What a moderator wrote to the creator. It may have several lines. */
function Reason({ children }) {
  if (!children) return null;
  return (
    <p className="mt-1.5 whitespace-pre-line [overflow-wrap:anywhere]">
      <span className="font-semibold">Reason: </span>
      {children}
    </p>
  );
}

/**
 * What is special about this campaign, above what it needs: it is your own,
 * has ended or isn't open yet. Shows nothing for an active one of somebody
 * else.
 */
function CampaignNotice({ campaign, isCreator, onEnded }) {
  const { status } = campaign;
  const reason = useModerationReason(
    campaign, isCreator && (status === 'rejected' || status === 'flagged'),
  );
  // "End campaign" goes when it was used
  const box = useRef(null);
  useLostFocus(box, isCreator && status !== 'active');

  const getNotice = () => {
    switch (status) {
      case 'active':
        if (!isCreator) return null;
        return (
          <Notice
            title="This is your campaign"
            action={<EndCampaign campaign={campaign} onEnded={onEnded} />}
          >
            {asksFor(campaign, 'goods')
              ? 'Everyone who pledges is listed on this page.'
              : 'You can follow its progress on your dashboard.'}
          </Notice>
        );
      case 'closed':
        return listNeeds(campaign).every((need) => isNeedComplete(campaign, need)) ? (
          <Notice look="success" title="Goal reached">
            This campaign received everything it asked for.
          </Notice>
        ) : (
          <Notice title="This campaign has ended">
            Thank you to everyone who took part.
          </Notice>
        );
      case 'pending':
        return <Notice title="Waiting for review">{canSee(isCreator)}</Notice>;
      case 'flagged':
        return (
          <Notice look="warning" title="Under review">
            A moderator is looking at it again. {canSee(isCreator)}
            <Reason>{reason}</Reason>
          </Notice>
        );
      case 'rejected':
        return (
          <Notice
            look="error"
            title="This campaign was rejected"
            action={isCreator && (
              <Link
                to={`/campaigns/${campaign.slug}/edit`}
                className={buttonVariants({ variant: 'outline' })}
              >
                Edit campaign
              </Link>
            )}
          >
            {isCreator && 'You can change it and send it for review again. '}
            {canSee(isCreator)}
            <Reason>{reason}</Reason>
          </Notice>
        );
      default:
        return null;
    }
  };

  const notice = getNotice();
  if (!notice) return null;
  return <div ref={box} tabIndex={-1} className="mb-8 rounded-xl">{notice}</div>;
}

export { CampaignNotice };
