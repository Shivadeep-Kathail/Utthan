import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  findRefused, needsSchema, NEW_CAMPAIGN, placeSchema, storySchema,
} from '@/utils/campaignRules';

export const STEPS = [
  { key: 'story', name: 'Your story' },
  { key: 'needs', name: 'What you need' },
  { key: 'place', name: 'Place and photos' },
  { key: 'check', name: 'Check and send' },
];
export const CHECK = STEPS.length - 1;

/** Each step is a form of its own, so "Next" checks nothing but this step. */
const useStep = (key, schema) =>
  useForm({
    resolver: zodResolver(schema),
    defaultValues: NEW_CAMPAIGN[key],
    // FormStep does it, in the order in which the fields are on the page
    shouldFocusError: false,
  });

/** Checks a step. Resolves to its answers as they are sent, or to null. */
async function check(form) {
  let answers = null;
  await form.handleSubmit((data) => { answers = data; })();
  return answers;
}

/**
 * The four steps to create a campaign.
 *
 *   forms    { story, needs, place }, from react-hook-form
 *   view     { step, focus }: the step that is open, and what gets the focus
 *            there: 'heading' or 'error', or null at the very start. It is a new
 *            object every time something should get it
 *   reached  the last step that was open. It and those before it can be opened
 *   answers  what the steps said when they were checked, for the last step
 *   goTo     opens a step. Going forward checks every step on the way, and
 *            stops at the first one with errors. Going back checks nothing
 *   finish   checks the photos again, once they are uploaded. Resolves to all
 *            answers, or to null
 *   refuse   shows an error of the server at the field that it is about.
 *            Returns false when it isn't about any
 */
export function useCampaignSteps() {
  const forms = {
    story: useStep('story', storySchema),
    needs: useStep('needs', needsSchema),
    place: useStep('place', placeSchema),
  };
  const [view, setView] = useState({ step: 0, focus: null });
  const [reached, setReached] = useState(0);
  const [answers, setAnswers] = useState({});

  const open = (step, focus = 'heading') => {
    setView({ step, focus });
    setReached((last) => Math.max(last, step));
  };

  const goTo = async (target) => {
    const checked = {};
    for (let step = view.step; step < target; step += 1) {
      const { key } = STEPS[step];
      checked[key] = await check(forms[key]);
      if (!checked[key]) {
        open(step, 'error');
        return;
      }
    }
    setAnswers((current) => ({ ...current, ...checked }));
    open(target);
  };

  const finish = async () => {
    const place = await check(forms.place);
    if (!place) open(STEPS.findIndex(({ key }) => key === 'place'), 'error');
    return place && { ...answers, place };
  };

  const refuse = (err) => {
    const found = findRefused(err);
    if (!found) return false;
    forms[found.step].setError(found.field, { message: found.message });
    open(STEPS.findIndex(({ key }) => key === found.step), 'error');
    return true;
  };

  return { forms, view, reached, answers, goTo, finish, refuse };
}
