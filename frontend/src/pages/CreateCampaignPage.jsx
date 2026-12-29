import { useRef, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { createCampaign } from '@/api/campaigns.api';
import { CampaignSent } from '@/components/create/CampaignSent';
import { CheckAnswers } from '@/components/create/CheckAnswers';
import { ContactFields } from '@/components/create/ContactFields';
import { FormStep, StepList } from '@/components/create/FormSteps';
import { LeaveQuestion } from '@/components/create/LeaveQuestion';
import { NeedFields } from '@/components/create/NeedFields';
import { PlaceFields } from '@/components/create/PlaceFields';
import { StoryFields } from '@/components/create/StoryFields';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { CHECK, STEPS, useCampaignSteps } from '@/hooks/useCampaignSteps';
import { useLeaveQuestion } from '@/hooks/useLeaveQuestion';
import { isUploading, usePhotos } from '@/hooks/usePhotos';
import { useSending } from '@/hooks/useSending';
import { toCampaign } from '@/utils/campaignRules';

/** The contact details aren't a part of the story, so a line is above them. */
function StoryStep({ form }) {
  return (
    <StoryFields form={form}>
      <div className="border-t border-border pt-6"><ContactFields form={form} isOrganiser /></div>
    </StoryFields>
  );
}

const FIELDS = { story: StoryStep, needs: NeedFields, place: PlaceFields };

/** The buttons below a step: the way back, and the main one. */
function StepButtons({ onBack, isBusy = false, children }) {
  return (
    <div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {onBack && <Button variant="ghost" disabled={isBusy} onClick={onBack}>Back</Button>}
      {children}
    </div>
  );
}

/**
 * Create a campaign in four steps. The answers are only in this page: nothing
 * is kept in the browser or in the address, because payout details are among
 * them. So it asks before they are lost.
 */
function CreateCampaignPage() {
  const { forms, view, reached, answers, goTo, finish, refuse } = useCampaignSteps();
  const photos = usePhotos(forms.place);
  const [cover, images] = useWatch({
    control: forms.place.control, name: ['coverImage', 'images'],
  });
  const needs = useWatch({ control: forms.needs.control, name: 'needs' });
  const placeHint = needs.includes('people')
    ? 'Volunteers will come here, so put the pin on the exact meeting place.'
    : undefined;
  const sending = useSending();
  const [isWaiting, setIsWaiting] = useState(false); // for photos, before it is sent
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const page = useRef(null);

  // Each has to be read, or react-hook-form doesn't keep it up to date
  const isDirty = Object.values(forms).map(({ formState }) => formState.isDirty).includes(true);
  const hasErrors = STEPS.map(
    ({ key }) => key in forms && Object.keys(forms[key].formState.errors).length > 0,
  );
  const isUnfinished = isDirty && !sent;
  const isBusy = isWaiting || sending.state !== 'idle';
  const question = useLeaveQuestion({
    isUnfinished,
    // Once the server is asked, leaving doesn't stop it any more
    isAsking: isUnfinished && (isWaiting || sending.state === 'idle'),
  });

  const send = async () => {
    setError('');
    setIsWaiting(true);
    await photos.waitForAll();
    // They may have left the page while they waited
    const all = page.current && (await finish());
    setIsWaiting(false);
    if (!all) return;

    try {
      const { data } = await sending.send(() => createCampaign(toCampaign(all)));
      setSent(data.campaign);
      if (!page.current) {
        toast.success(
          'Your campaign is under review and will be visible publicly once approved.',
          { duration: 6000 },
        );
      }
    } catch (err) {
      if (!page.current) toast.error(`"${all.story.title}" wasn't sent. ${err.message}`);
      else if (!refuse(err)) setError(err.message);
    }
  };

  // The button says "Sent" first
  if (sent && sending.state === 'idle') return <CampaignSent campaign={sent} />;

  const isOnTheWay = [...cover, ...images].some(isUploading);

  return (
    <div ref={page} className="pt-2">
      <h1 className="text-3xl font-semibold md:text-4xl">Start a campaign</h1>
      <div className="mt-6 grid min-[60rem]:grid-cols-[max-content_minmax(0,42rem)]">
        <StepList
          steps={STEPS}
          current={view.step}
          reached={reached}
          errors={hasErrors}
          isBusy={isBusy}
          onOpen={goTo}
          className="sticky top-20 self-start max-[60rem]:hidden"
        />
        <div className="min-w-0">
          {STEPS.slice(0, reached + 1).map(({ key, name }, index) => {
            const Fields = FIELDS[key];
            return (
              <FormStep key={key} index={index} count={STEPS.length} name={name} view={view}>
                {Fields ? (
                  <form
                    noValidate
                    onSubmit={(event) => {
                      event.preventDefault();
                      goTo(reached === CHECK ? CHECK : index + 1);
                    }}
                  >
                    <Fields form={forms[key]} photos={photos} placeHint={placeHint} />
                    <StepButtons
                      // After "Change" there is one way: back to the last step
                      onBack={index > 0 && reached < CHECK && (() => goTo(index - 1))}
                    >
                      <Button type="submit">{reached === CHECK ? 'Done' : 'Next'}</Button>
                    </StepButtons>
                  </form>
                ) : (
                  <>
                    <CheckAnswers
                      answers={answers}
                      cover={cover}
                      images={images}
                      isBusy={isBusy}
                      onChange={goTo}
                    />
                    <p className="mt-6">A moderator reviews your campaign before it goes public.</p>
                    <FieldError className="mt-3">{error}</FieldError>
                    <StepButtons isBusy={isBusy} onBack={() => goTo(index - 1)}>
                      <Button
                        state={isWaiting ? 'sending' : sending.state}
                        sendingLabel={isOnTheWay ? 'Uploading photos…' : 'Sending…'}
                        doneLabel="Sent"
                        onClick={send}
                      >
                        Send for review
                      </Button>
                    </StepButtons>
                  </>
                )}
              </FormStep>
            );
          })}
        </div>
      </div>

      <LeaveQuestion
        question={question}
        title="Leave without sending?"
        description="Your answers and photos will be lost."
      />
    </div>
  );
}

export default CreateCampaignPage;
