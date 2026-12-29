import { useId } from 'react';
import { Lock } from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { EventAnswer, NeedAnswers } from '@/components/create/Answer';
import { ContactFields } from '@/components/create/ContactFields';
import { EventFields } from '@/components/create/EventFields';
import { LeaveQuestion } from '@/components/create/LeaveQuestion';
import { PayoutFields } from '@/components/create/PayoutFields';
import { PlaceFields } from '@/components/create/PlaceFields';
import { SaveBar } from '@/components/create/SaveBar';
import { StoryFields } from '@/components/create/StoryFields';
import { ErrorSummary } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { useEditForm } from '@/hooks/useEditForm';
import { cn } from '@/lib/utils';
import { hasStarted } from '@/utils/eventTime';
import { asksFor } from '@/utils/needs';

const SAVED_AT_ONCE = 'Your changes will be saved immediately.';

/** What the creator should know before saving, by the status of the campaign. */
const SAVE_NOTES = {
  pending: 'Your campaign will be reviewed before going live.',
  active: '', // the text below the title says it
  rejected: 'Saving will submit your campaign for review again.',
  flagged: SAVED_AT_ONCE,
  closed: SAVED_AT_ONCE,
};
/** Instead of the one for a rejected campaign, when nothing else was changed. */
const NOT_SENT_AGAIN =
  "Your contact details will be saved immediately. This doesn't send your campaign for review.";

const KEPT = 'Leave the fields empty to keep them, or enter new ones.';

// On a computer the form is where it is on the page for a new campaign, with
// the names of the sections instead of the steps. Their column isn't in rem:
// with larger text the form needs the room more
const COLUMNS =
  'grid gap-y-6 min-[60rem]:grid-cols-[200px_minmax(0,42rem)] min-[60rem]:gap-x-[65px] min-[75rem]:grid-cols-[256px_minmax(0,42rem)] min-[75rem]:gap-x-[113px]';
const CARD = 'rounded-xl border border-border bg-card p-4 sm:p-5';

function Section({ title, children }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(COLUMNS, 'border-t border-border py-10 first:border-t-0 first:pt-0')}>
      <h2 id={id} className="self-start text-2xl font-semibold min-[60rem]:sticky min-[60rem]:top-20">
        {title}
      </h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/**
 * What the campaign asks for, only to read. Once its event has started, when
 * that is belongs to it.
 */
function LockedNeeds({ campaign, isEventLocked }) {
  return (
    <div className={CARD}>
      <p className="flex items-start gap-2 text-sm">
        <Lock className="mt-0.75 size-4 shrink-0" aria-hidden="true" />
        This can&apos;t be changed.
      </p>
      <dl className="mt-4 space-y-3 border-t border-border pt-4">
        <NeedAnswers campaign={campaign} />
        {isEventLocked && <EventAnswer campaign={campaign} />}
      </dl>
    </div>
  );
}

/** The payout details, also when the saved ones couldn't be loaded. */
function Payout({ form, isOrganiser, isPayoutUnknown }) {
  return (
    <div className={cn(CARD, 'space-y-5')}>
      {isPayoutUnknown && (
        <Notice look="warning" title="The saved payout details could not be loaded.">{KEPT}</Notice>
      )}
      <PayoutFields
        form={form}
        note={`Only ${isOrganiser ? 'you' : 'the organiser'} and Utthan's admins can see this.`}
      />
    </div>
  );
}

/** The contact details, also when the saved ones couldn't be loaded. */
function Contact({ form, isOrganiser, isContactUnknown }) {
  return (
    <div className={cn(CARD, 'space-y-5')}>
      {isContactUnknown && (
        <Notice look="warning" title="The saved contact details could not be loaded.">{KEPT}</Notice>
      )}
      <ContactFields form={form} isOrganiser={isOrganiser} />
    </div>
  );
}

/**
 * Edit a campaign on one page, with the sections of the form for a new one. All
 * is checked at once, so what is wrong is listed above the button.
 *
 * - campaign:        as it is saved, see useCampaignToEdit
 * - isOrganiser:     false for an admin who edits somebody else's
 * - isLimited:       only its payout and contact details can be changed
 * - isPayoutUnknown, isContactUnknown: the saved ones couldn't be loaded
 */
function EditForm({ campaign, isOrganiser, isLimited, isPayoutUnknown, isContactUnknown }) {
  const {
    page, form, hasEvent, photos, submit, state, isWaiting, isChanged, isContactOnly, canSave,
    problems, attempt, error, review, leaving,
  } = useEditForm({ campaign, isOrganiser, isLimited, isPayoutUnknown });

  const payout = asksFor(campaign, 'money') && (
    <Payout form={form} isOrganiser={isOrganiser} isPayoutUnknown={isPayoutUnknown} />
  );
  const contact = (
    <Contact form={form} isOrganiser={isOrganiser} isContactUnknown={isContactUnknown} />
  );
  // The server says so only after the first approval. Admins can move the
  // campaigns of others anywhere
  const { originalLocation, maxMoveKm } = campaign;
  const moveLimit = isOrganiser && originalLocation
    ? { center: originalLocation, km: maxMoveKm }
    : undefined;
  const getNote = () => {
    if (!isOrganiser) return SAVED_AT_ONCE;
    if (campaign.status === 'rejected' && isContactOnly) return NOT_SENT_AGAIN;
    return SAVE_NOTES[campaign.status];
  };
  const note = getNote();
  const end = (problems.length > 0 || note) && (
    <div className="space-y-4 pb-3">
      {problems.length > 0 && <ErrorSummary key={attempt} errors={problems} />}
      {note && <p>{note}</p>}
    </div>
  );

  return (
    <>
      <form ref={page} noValidate onSubmit={submit} className={cn(isLimited && 'max-w-2xl')}>
        {isLimited ? (
          <div className="space-y-6">
            {payout}
            {contact}
            {end}
          </div>
        ) : (
          <>
            <Section title="Your story"><StoryFields form={form} /></Section>
            {/* Not a part of the story: changing that hides a live campaign */}
            <Section title="Contact">{contact}</Section>
            <Section title="What you need">
              <div className="space-y-6">
                <LockedNeeds campaign={campaign} isEventLocked={!hasEvent} />
                {payout}
                {hasEvent && (
                  <div className={CARD}>
                    <EventFields
                      form={form}
                      note={hasStarted(campaign)
                        ? 'This date has passed, so please choose a new one.'
                        : undefined}
                    />
                  </div>
                )}
              </div>
            </Section>
            <Section title="Place and photos">
              <PlaceFields form={form} photos={photos} moveLimit={moveLimit} />
            </Section>
            {end && (
              <div className={cn(COLUMNS, 'border-t border-border pt-8')}>
                <div className="min-w-0 min-[60rem]:col-start-2">{end}</div>
              </div>
            )}
          </>
        )}
        <SaveBar
          isChanged={isChanged}
          canSave={canSave}
          state={state}
          sendingLabel={isWaiting ? 'Uploading photos…' : 'Saving…'}
          error={error}
          hasLine={!end}
          columns={isLimited ? '' : COLUMNS}
        />
      </form>

      <ConfirmDialog
        open={review.isOpen}
        onOpenChange={(isOpen) => { if (!isOpen) review.close(); }}
        title="Send for review again?"
        description="Your campaign is live. These changes have to be reviewed, so it will be hidden and won't accept contributions until a moderator approves it."
        confirmLabel="Save and send for review"
        cancelLabel="Keep editing"
        loading={state === 'sending'}
        onConfirm={review.confirm}
      />
      <LeaveQuestion
        question={leaving}
        title="Leave without saving?"
        description="Your changes will be lost."
      />
    </>
  );
}

export { EditForm };
