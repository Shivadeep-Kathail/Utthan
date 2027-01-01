import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { updateCampaign } from '@/api/campaigns.api';
import { useLeaveQuestion } from '@/hooks/useLeaveQuestion';
import { useNavigateWhileOpen } from '@/hooks/useNavigateWhileOpen';
import { isUploading, usePhotos } from '@/hooks/usePhotos';
import { useQuestion } from '@/hooks/useQuestion';
import { useSending } from '@/hooks/useSending';
import {
  findRefused, getEditSchema, isContactOnly, toAnswers, toChanges,
} from '@/utils/campaignRules';
import { checkForm } from '@/utils/checkForm';
import { canChangeEvent } from '@/utils/eventTime';
import { waitForDialog } from '@/utils/motion';
import { asksFor } from '@/utils/needs';

/** Changing any of these on a live campaign sends it back for review. */
const REVIEWED_FIELDS = ['title', 'description', 'category', 'tags', 'coverImage', 'images'];

/** What can be wrong, in the order of the page, and the id of its field there. */
const FIELD_IDS = {
  title: 'campaign-title',
  description: 'campaign-description',
  category: 'campaign-category',
  tags: 'campaign-tags',
  contactPhone: 'contact-phone',
  contactEmail: 'contact-email',
  'payoutDetails.upiId': 'payout-upiId',
  'payoutDetails.accountHolderName': 'payout-accountHolderName',
  'payoutDetails.accountNumber': 'payout-accountNumber',
  'payoutDetails.ifsc': 'payout-ifsc',
  'event.day': 'event-day',
  'event.from': 'event-from',
  'event.lastDay': 'event-last-day',
  'event.to': 'event-to',
  'location.address': 'location-search',
  'location.coordinates': 'location-search',
  coverImage: 'campaign-cover',
  images: 'campaign-photos-box',
};
const FIELDS = Object.keys(FIELD_IDS);

/** The gallery and the tags are lists, so compare what is in them. */
const isChanged = (value, before) => JSON.stringify(value) !== JSON.stringify(before);

/** Also when it is inside: { payoutDetails: { method: false, upiId: true } } */
const hasTrue = (value) =>
  value === true || (Boolean(value) && Object.values(value).some(hasTrue));

/**
 * The form to edit a campaign that is saved, and what happens to it.
 *
 *   page       ref for the form's element. Without it, the page was left
 *   form       from react-hook-form, for the fields
 *   hasEvent   it has the date of the event, because that can still be changed
 *   photos     from usePhotos, for the fields
 *   submit     for the form's onSubmit. It checks everything, waits for photos,
 *              and asks before a live campaign has to be reviewed again
 *   state      of its button, see Button
 *   isWaiting  for photos, before it is sent
 *   isChanged  something is different from what is saved
 *   isContactOnly  nothing is different but the contact details
 *   canSave    also without a change when that sends it for review again
 *   problems   what is wrong, as { id, message } for ErrorSummary. It is empty
 *              until somebody tried to save
 *   attempt    a new number for every try with something wrong
 *   error      what the server said, when it isn't about a field
 *   review     the question about the review: { isOpen, close, confirm }
 *   leaving    the question before unsaved changes are lost
 */
export function useEditForm({ campaign, isOrganiser, isLimited, isPayoutUnknown }) {
  // The fields stay when the event starts meanwhile. The server refuses it then
  const [hasEvent] = useState(() => asksFor(campaign, 'people') && canChangeEvent(campaign));
  const [saved] = useState(() => toAnswers(campaign));
  const [schema] = useState(() =>
    getEditSchema({
      hasPayout: asksFor(campaign, 'money'),
      event: hasEvent && saved.event,
      isLimited,
      // An admin can't know those that aren't there, such as of a deleted account
      isPayoutUnknown: isPayoutUnknown || (!isOrganiser && !campaign.payoutDetails),
    }));
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: saved,
    shouldFocusError: false, // ErrorSummary does it, also for photos
  });
  const photos = usePhotos(form);
  const [cover, images] = useWatch({ control: form.control, name: ['coverImage', 'images'] });
  const sending = useSending();
  const question = useQuestion();
  const navigate = useNavigateWhileOpen();
  const page = useRef(null);
  const [isWaiting, setIsWaiting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');

  const { errors, isDirty, dirtyFields } = form.formState;
  const changed = Object.keys(dirtyFields).filter((name) => hasTrue(dirtyFields[name]));
  const isUnfinished = isDirty && !isSaved;
  // The server sends a rejected campaign of theirs for review with every save
  const canSave = isDirty || (isOrganiser && campaign.status === 'rejected');
  const leaving = useLeaveQuestion({
    isUnfinished,
    // Once the server is asked, leaving doesn't stop it any more
    isAsking: isUnfinished && (isWaiting || sending.state === 'idle'),
  });

  // One for each field, the first in the order above
  const problems = new Map();
  FIELDS.forEach((name) => {
    const message = name.split('.').reduce((inside, key) => inside?.[key], errors)?.message;
    // A cover photo that failed is in the place of its field
    const isFailedCover = name === 'coverImage' && cover.length > 0;
    const id = isFailedCover ? 'campaign-cover-box' : FIELD_IDS[name];
    if (message && !problems.has(id)) problems.set(id, { id, message });
  });

  // Once all is right again, the summary stays away until the next try. It would
  // take the focus from somebody who is still typing
  const isRight = problems.size === 0;
  useEffect(() => { if (isRight) setAttempt(0); }, [isRight]);

  const showProblems = () => setAttempt((last) => last + 1);

  const save = async (changes) => {
    let updated;
    try {
      const { data } = await sending.send(() => updateCampaign(campaign.slug, changes));
      updated = data.campaign;
    } catch (err) {
      if (!page.current) {
        toast.error(`"${campaign.title}" wasn't saved. ${err.message}`);
        return false;
      }
      if (question.isOpen) {
        question.close();
        await waitForDialog(); // it gives the focus back when it closes
      }
      const refused = findRefused(err);
      if (refused && FIELDS.includes(refused.field)) {
        form.setError(refused.field, { message: refused.message });
        showProblems();
      } else {
        setError(err.message);
      }
      return false;
    }

    setIsSaved(true);
    const isReviewed = updated.status === 'pending' && campaign.status !== 'pending';
    toast.success(
      isReviewed
        ? 'Changes saved. Your campaign will be public once it has been reviewed.'
        : 'Campaign updated successfully!',
      { duration: isReviewed ? 6000 : 4000 },
    );
    navigate(`/campaigns/${updated.slug}`, { replace: true });
    return true;
  };

  /** Resolves to the checked answers with all photos, or to null. */
  const finish = async () => {
    const answers = await checkForm(form);
    if (!answers || ![...cover, ...images].some(isUploading)) return answers;
    setIsWaiting(true);
    await photos.waitForAll();
    // Again: one may have failed. They may also have left the page meanwhile
    const latest = page.current && (await checkForm(form));
    setIsWaiting(false);
    return latest;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSave || isWaiting || isSaved || sending.state !== 'idle') return;
    setError('');
    const answers = await finish();
    if (!answers) {
      showProblems();
      return;
    }

    const changes = toChanges(answers, changed);
    // Another way to be paid was chosen, and then nothing was filled in
    if (Object.values(changes).every((value) => value === undefined)) {
      setError('Nothing was changed yet.');
      return;
    }
    const needsReview =
      isOrganiser &&
      campaign.status === 'active' &&
      REVIEWED_FIELDS.some((name) => name in changes && isChanged(changes[name], campaign[name]));
    if (needsReview) question.ask(changes);
    else await save(changes);
  };

  const getState = () => {
    if (isWaiting) return 'sending';
    // Until the next page is there
    return isSaved ? 'done' : sending.state;
  };

  return {
    page,
    form,
    hasEvent,
    photos,
    submit,
    state: getState(),
    isWaiting,
    isChanged: isDirty,
    isContactOnly: isContactOnly(changed),
    canSave,
    problems: attempt > 0 ? [...problems.values()] : [],
    attempt,
    error,
    review: {
      isOpen: question.isOpen,
      close: question.close,
      confirm: () => save(question.about),
    },
    leaving,
  };
}
