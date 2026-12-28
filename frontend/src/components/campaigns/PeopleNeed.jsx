import { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useGift } from '@/hooks/useGift';
import { useHeld } from '@/hooks/useHeld';
import { useParticipation } from '@/hooks/useParticipation';
import { getProgress, isNeedComplete, roundPercentage } from '@/utils/campaigns';
import { toLogin } from '@/utils/login';
import { getTrackName } from '@/utils/ownGifts';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { LiveNote } from '@/components/campaigns/LiveNote';
import { NeedRow } from '@/components/campaigns/NeedRow';
import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { Thanks } from '@/components/campaigns/Thanks';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';

const inPeople = (count) => `${count} ${count === 1 ? 'person' : 'people'}`;

/**
 * The volunteers that a campaign needs. One person joins once, so there is
 * only a button. Who has joined can always leave, also after the campaign has
 * ended.
 *
 * Its properties are those of MoneyNeed.
 */
function PeopleNeed({ campaign: latest, canTakePart, refresh, holdStatus, liveStart }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const titleId = useId();
  const [isAsking, setIsAsking] = useState(false); // whether to leave for good

  const gift = useGift({ campaign: latest, refresh, holdStatus });
  const { campaign } = gift;
  const participation = useParticipation({ campaign: latest, gift });
  const { hasJoined, isJoining, isChecking } = participation;
  // The button first says "Done", and then what it does next
  const isLeaving = useHeld(hasJoined, gift.state !== 'idle');

  const count = campaign.participantCount ?? 0;
  const goal = campaign.participantGoal ?? 0;
  const left = Math.max(goal - count, 0);
  const isActive = campaign.status === 'active';
  const isFull = isNeedComplete(campaign, 'people');
  const canJoin = canTakePart && !isFull;

  const handleClick = () => {
    if (!isAuthenticated) navigate('/login', toLogin(campaign, 'join this campaign', location));
    else if (!hasJoined) participation.join();
    // There is no way back into a campaign that has ended
    else if (isActive) participation.leave();
    else setIsAsking(true);
  };

  const headline = () => {
    if (isFull && !gift.isFilling) {
      return goal === 1 ? 'The only place is taken' : `All ${goal} places are taken`;
    }
    if (!isActive) return `${count} of ${goal} places taken`;
    return `${left} ${left === 1 ? 'place' : 'places'} left`;
  };
  const percentage = roundPercentage(getProgress(campaign, 'people').percentage);
  // After the end, the headline already has the numbers
  const facts = isActive
    ? `${count} of ${goal} participants${hasJoined ? ' including you' : ''}, ${percentage}%`
    : `${percentage}%${hasJoined ? ', including you' : ''}`;

  return (
    <section ref={gift.box} aria-labelledby={titleId}>
      <NeedRow
        title="Volunteers"
        titleId={titleId}
        facts={facts}
        headline={headline()}
        track={
          <StitchTrack
            name={getTrackName(campaign, 'people')}
            need="people"
            goal={goal}
            given={count}
            mine={
              canTakePart || hasJoined
                ? { given: hasJoined ? 1 : 0, selected: isJoining ? 1 : 0 }
                : undefined
            }
            format={inPeople}
            note={
              <LiveNote
                name={getTrackName(campaign, 'people')}
                total={latest.participantCount ?? 0}
                start={liveStart}
                describe={(amount) => `${inPeople(amount)} just joined`}
              />
            }
          />
        }
      >
        {(hasJoined || canJoin || gift.state !== 'idle') && (
          <Button
            variant={isLeaving ? 'outline' : 'default'}
            // Wide enough for both
            className="min-w-39 max-[18rem]:min-w-0"
            state={isChecking ? 'sending' : gift.state}
            sendingLabel={isChecking ? 'Checking…' : undefined}
            onClick={handleClick}
          >
            {isLeaving ? 'Leave campaign' : 'Join campaign'}
          </Button>
        )}
      </NeedRow>

      {isActive && isFull && !hasJoined && canTakePart && (
        <p className="-mt-3 pb-4 text-sm text-muted-foreground">
          A place becomes free when someone leaves.
        </p>
      )}
      {(canTakePart || hasJoined) && (
        // Always as high as one line, so nothing moves
        <div className="-mt-3 min-h-[calc(1.4375rem+0.75rem)] pb-3 min-[60rem]:text-right">
          <Thanks>{gift.thanks}</Thanks>
          <FieldError className="min-[60rem]:justify-end">{participation.error}</FieldError>
        </div>
      )}

      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title="Leave this campaign?"
        description="It is not active, so you can't join it again."
        subject={{ label: 'Campaign', name: campaign.title }}
        confirmLabel="Leave campaign"
        cancelLabel="Stay"
        look="strong"
        onConfirm={() => {
          setIsAsking(false);
          participation.leave();
        }}
      />
    </section>
  );
}

export { PeopleNeed };
