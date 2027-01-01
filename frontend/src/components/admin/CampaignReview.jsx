import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { ACTIONS, getValidActions, isOwn, splitActions } from '@/components/admin/campaignActions';
import { CampaignDetails, DetailsSkeleton } from '@/components/admin/CampaignDetails';
import { StatusTags } from '@/components/admin/CampaignQueue';
import { CampaignSteps } from '@/components/admin/CampaignSteps';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { DotsMenu } from '@/components/admin/DotsMenu';
import { ListError } from '@/components/dashboard/Rows';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { MenuItem } from '@/components/ui/menu';
import { useAuth } from '@/context/AuthContext';
import { useCampaignReview } from '@/hooks/useCampaignReview';
import { useQuestion } from '@/hooks/useQuestion';
import { useShortcuts } from '@/hooks/useShortcuts';
import { cn } from '@/lib/utils';
import { canChangeEvent, canJoinAt, describeClosed, hasEnded } from '@/utils/eventTime';
import { isFocusLost } from '@/utils/focus';
import { formatLabel } from '@/utils/format';
import { asksFor } from '@/utils/needs';

/** The key that does the same. Not where there is probably no keyboard or no room. */
function Key({ children }) {
  return (
    <kbd
      aria-hidden="true"
      className="rounded-sm border border-current/50 px-1.5 font-sans text-xs leading-4.5 font-semibold max-sm:hidden pointer-coarse:hidden"
    >
      {children}
    </kbd>
  );
}

/** The start of a review is on the screen, and is read out. */
function goToStart(box) {
  const panel = box.closest('[data-slot="side-panel"]');
  if (panel) {
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
    return;
  }
  const heading = box.querySelector('h2');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'nearest' });
}

/** Why somebody can't let it go live. The buttons for that aren't there then. */
function Hindrance({ campaign, user }) {
  if (campaign.isDeleted || !['pending', 'flagged'].includes(campaign.status)) return null;
  if (campaign.creator?.erasedAt) {
    return (
      <Notice look="warning" title="The creator's account was deleted">
        This campaign can&apos;t go live any more. You can reject or delete it.
      </Notice>
    );
  }
  if (campaign.creator?.isDeleted) {
    return (
      <Notice look="warning" title="The creator's account is deactivated">
        This campaign can&apos;t go live until an admin recovers the account.
      </Notice>
    );
  }
  if (!isOwn(campaign, user)) return null;
  return (
    <Notice title="This is your own campaign">
      Another moderator or admin has to{' '}
      {campaign.status === 'pending' ? 'approve' : 'reinstate'} it.
    </Notice>
  );
}

/**
 * The date has passed, so nobody can join any more. A warning where somebody
 * decides whether it goes live. A closed campaign has nothing to join anyway.
 */
function PassedDate({ campaign }) {
  if (campaign.isDeleted || campaign.status === 'closed') return null;
  if (!asksFor(campaign, 'people') || canJoinAt(campaign)) return null;
  return (
    <Notice
      look={['pending', 'flagged'].includes(campaign.status) ? 'warning' : 'neutral'}
      title={describeClosed(campaign)}
    >
      {hasEnded(campaign) && 'Nobody can join it any more. '}
      {canChangeEvent(campaign) && 'Its creator can still choose another date.'}
    </Notice>
  );
}

/** Its status in one word, for a sentence. */
const describeStatus = ({ isDeleted, status }) => (isDeleted ? 'deleted' : status);

/**
 * Everything about one campaign, and what a moderator can do with it.
 *
 * - campaign:   as it is in the list. The rest is loaded here
 * - steps:      { position, total, goPrevious, goNext }, see CampaignSteps
 * - hasStatus:  the tab doesn't already say what status it has
 * - takesFocus: somebody opened it, so it begins at its start
 * - isInPanel:  on phones and tablets. The panel then has its title and steps
 * - onDecided:  gets the name of the action and the campaign, when the server
 *               has confirmed it
 * - onOutdated: somebody else has changed it, so the list is out of date too
 */
function CampaignReview({
  campaign: listed, steps, hasStatus, takesFocus, isInPanel = false, onDecided, onOutdated,
}) {
  const { user } = useAuth();
  const review = useCampaignReview(listed._id);
  const campaign = review.campaign ?? listed;
  const question = useQuestion();
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [isDecided, setIsDecided] = useState(false);
  const [wasChanged, setWasChanged] = useState(false); // by somebody else

  const box = useRef(null);
  useEffect(() => { if (takesFocus) goToStart(box.current); }, [takesFocus]);

  const actions = getValidActions(campaign, user);
  const { buttons, menu } = splitActions(actions);
  const menuButton = useRef(null);
  // Nobody decides about something they haven't seen
  const canDecide = review.campaign !== null && !review.isLoading && !isDecided;
  const ask = (name) => {
    setError('');
    question.ask(name);
  };
  useShortcuts(box, {
    ...(steps.goNext && { j: steps.goNext }),
    ...(steps.goPrevious && { k: steps.goPrevious }),
    ...Object.fromEntries(
      actions
        .filter((name) => canDecide && ACTIONS[name].shortcut)
        .map((name) => [ACTIONS[name].shortcut.toLowerCase(), () => ask(name)]),
    ),
  });

  const decide = async (reason) => {
    const name = question.about;
    setIsSending(true);
    setError('');
    try {
      const answer = await ACTIONS[name].run(campaign, reason);
      toast.success(ACTIONS[name].done);
      setIsDecided(true);
      question.close();
      onDecided(name, answer.data?.campaign ?? campaign);
      return true;
    } catch (err) {
      if (err.status === 409 || err.status === 404) {
        question.close();
        setWasChanged(true);
        onOutdated();
        await review.reload();
        // The button that asked may have gone
        requestAnimationFrame(() => { if (box.current && isFocusLost()) goToStart(box.current); });
      } else {
        setError(err.message || 'Action failed.');
      }
      return false;
    } finally {
      setIsSending(false);
    }
  };

  const action = ACTIONS[question.about];
  const [before, now] = [listed, campaign].map(describeStatus);

  // In view during the whole review: below the header of the site, or at the end
  // of the panel, where a thumb reaches them. Not on a phone with very large text,
  // where they would cover half of the screen
  const decisions = (
    <div
      className={cn(
        'sticky z-10 flex flex-wrap items-center gap-2 bg-background',
        isInPanel
          ? '-mx-4 -mb-5 bottom-0 border-t border-border px-4 py-3 max-sm:[@media(max-height:32rem)]:static md:-mx-6 md:px-6'
          : 'top-16 border-b border-border py-5',
      )}
    >
      {buttons.map((name) => {
        const { label, look, shortcut } = ACTIONS[name];
        return (
          <Button
            key={name}
            variant={look ? 'outline' : 'default'}
            className="max-sm:grow"
            aria-keyshortcuts={shortcut}
            disabled={!canDecide}
            focusableWhenDisabled
            onClick={() => ask(name)}
          >
            {label}
            {shortcut && <Key>{shortcut}</Key>}
          </Button>
        );
      })}
      {menu.length > 0 && (
        <DotsMenu label="More actions" align="start" ref={menuButton} disabled={!canDecide}>
          {menu.map((name) => {
            const { icon: Icon, label } = ACTIONS[name];
            return (
              <MenuItem key={name} onClick={() => ask(name)}>
                <Icon aria-hidden="true" />
                {label}
              </MenuItem>
            );
          })}
        </DotsMenu>
      )}
    </div>
  );

  return (
    <div ref={box}>
      {!isInPanel && (
        <div className="flex items-start gap-4">
          {/* On the same line as the first title in the list. The focus on it is
              only for screen readers, like on the heading of a page */}
          <h2
            tabIndex={-1}
            className="min-w-0 flex-1 scroll-my-24 pt-1.5 text-2xl font-semibold [overflow-wrap:anywhere] outline-none"
          >
            {campaign.title}
          </h2>
          <CampaignSteps {...steps} />
        </div>
      )}
      <p className={cn('text-sm [overflow-wrap:anywhere] text-muted-foreground', !isInPanel && 'mt-1')}>
        {hasStatus && (
          <span className="mr-2 inline-flex flex-wrap gap-2 align-middle"><StatusTags campaign={campaign} /></span>
        )}
        {formatLabel(campaign.type)}, {formatLabel(campaign.category)}
        {campaign.creator?.name && ` · by ${campaign.creator.name}`}
        {!campaign.isDeleted && (
          <>
            {' · '}
            <a
              href={`/campaigns/${campaign.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-3 whitespace-nowrap text-foreground underline underline-offset-4 hover:decoration-2"
            >
              Open its page
              <ExternalLink className="ml-1 inline size-3.5 align-[-0.125em]" aria-hidden="true" />
              <span className="sr-only">in a new tab</span>
            </a>
          </>
        )}
      </p>

      {!isInPanel && decisions}
      <div className={isInPanel ? 'pt-6 pb-5' : 'pt-5'}>
        {review.campaign && (
          <div className="mb-6 space-y-3 empty:hidden">
            {/* On the tabs that say the status, only this tells that it has another one */}
            {(wasChanged || now !== before) && !review.isLoading && (
              <Notice
                look="warning"
                title={`This campaign has changed since ${wasChanged ? 'you opened it' : 'the list was loaded'}`}
              >
                {now === before ? 'This is how it is now.' : `It is now ${now}.`}{' '}
                Look at it again before you decide.
              </Notice>
            )}
            <Hindrance campaign={campaign} user={user} />
            <PassedDate campaign={campaign} />
          </div>
        )}
        {review.error && <ListError title="This campaign couldn't be loaded" source={review} />}
        {!review.error && !review.campaign && <DetailsSkeleton />}
        {review.campaign && (
          <CampaignDetails campaign={campaign} isAdmin={user?.role === 'admin'} />
        )}
      </div>
      {isInPanel && decisions}

      {action && (
        <ConfirmDialog
          open={question.isOpen}
          onOpenChange={(open) => { if (!open) question.close(); }}
          title={action.question}
          description={action.description}
          subject={{ label: 'Campaign', name: campaign.title }}
          confirmLabel={action.label}
          look={action.look}
          needsReason={action.needsReason}
          typeToConfirm={action.typeToConfirm}
          loading={isSending}
          error={error}
          // An item of the menu goes with it, so its button gets the focus back
          finalFocus={menu.includes(question.about) ? menuButton : undefined}
          onConfirm={decide}
        />
      )}
    </div>
  );
}

export { CampaignReview };
