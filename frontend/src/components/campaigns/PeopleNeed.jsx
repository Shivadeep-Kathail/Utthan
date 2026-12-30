import { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useGift } from '@/hooks/useGift';
import { useHeld } from '@/hooks/useHeld';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useParticipation } from '@/hooks/useParticipation';
import { getProgress, isNeedComplete, roundPercentage } from '@/utils/campaigns';
import { canJoinAt, describeClosed, describeLeaving, hasStarted } from '@/utils/eventTime';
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
 * only a button. How long that is possible depends on the date of the event,
 * see utils/eventTime.js. Who has joined can always leave, also after the event
 * or the campaign has ended.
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
  const isOver = !canJoinAt(campaign);
  const isOpen = isActive && !isOver;
  const isFull = isNeedComplete(campaign, 'people');
  const canJoin = canTakePart && !isFull && !isOver;
  const hasButton = hasJoined || canJoin || gift.state !== 'idle';
  useLostFocus(gift.box, !hasButton);

  const handleClick = () => {
    if (!isAuthenticated) navigate('/login', toLogin(campaign, 'join this campaign', location));
    else if (!hasJoined) participation.join();
    // Without a way back, it asks first
    else if (isOpen) participation.leave();
    else setIsAsking(true);
  };

  const headline = () => {
    if (isFull && !gift.isFilling) {
      return goal === 1 ? 'The only place is taken' : `All ${goal} places are taken`;
    }
    if (!isOpen) return `${count} of ${goal} places taken`;
    return `${left} ${left === 1 ? 'place' : 'places'} left`;
  };
  const percentage = roundPercentage(getProgress(campaign, 'people').percentage);
  // Once it is closed, the headline already has the numbers
  const facts = isOpen
    ? `${count} of ${goal} participants${hasJoined ? ' including you' : ''}, ${percentage}%`
    : `${percentage}%${hasJoined ? ', including you' : ''}`;

  const getNote = () => {
    // When the server has just refused somebody, it said why
    if (isOver) return participation.error ? '' : `${describeClosed(campaign)}.`;
    if (!canTakePart || hasJoined) return '';
    if (isFull) return 'A place becomes free when someone leaves.';
    return hasStarted(campaign) ? 'Already started, you can still join.' : '';
  };
  const note = getNote();

  return (
    <section ref={gift.box} tabIndex={-1} aria-labelledby={titleId} className="rounded-xl">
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
        {hasButton && (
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

      {note && <p className="-mt-3 pb-4 text-sm text-muted-foreground">{note}</p>}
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
        description={describeLeaving(campaign, isActive
          ? `${describeClosed(campaign)}. You can't join it again.`
          : "It is not active, so you can't join it again.")}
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
