import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigationType } from 'react-router-dom';
import { readOffer } from '@/api/offers.api';
import { ChosenPlace } from '@/components/campaigns/PlacePicker';
import { Notice } from '@/components/feedback/Notice';
import { AskedFor } from '@/components/give/AskedFor';
import { CardsLoading } from '@/components/give/CardGrid';
import { OfferForm } from '@/components/give/OfferForm';
import { OfferMatches } from '@/components/give/OfferMatches';
import { PlaceField } from '@/components/give/PlaceField';
import { UnderstoodOffer } from '@/components/give/UnderstoodOffer';
import { JumpButton } from '@/components/layout/JumpButton';
import { useIsAiOffered } from '@/hooks/useIsAiOffered';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useMatches } from '@/hooks/useMatches';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { useOffer } from '@/hooks/useOffer';
import { usePlace } from '@/hooks/usePlace';
import { STICKY_COLUMN, useStickyColumn } from '@/hooks/useStickyColumn';
import { cn } from '@/lib/utils';
import { outlineBriefly } from '@/utils/motion';
import {
  countMatches, EMPTY_OFFER, findWords, getTextError, isEmpty, listNeedsNear, toOffer, toRequest,
  withItem,
} from '@/utils/offers';

const NONE = [];

/** See 5 matches. Without any, what campaigns need may be there instead. */
function describeJump(count, needs) {
  if (count > 0) return `See ${count} ${count === 1 ? 'match' : 'matches'}`;
  return needs.length > 0 ? 'See what campaigns need' : 'See the results';
}

/**
 * "What can you give?": somebody says where they are and what they have, and
 * sees who needs it nearby. The AI only reads the sentence. Without it, people
 * choose from the list of what campaigns need, and the rest is the same.
 *
 * From 960px on, the matches are next to the sentence and what was understood,
 * which stay on the screen. Otherwise they are below, and a button leads there.
 * Before a search, what people near the place ask for is there instead.
 */
function GivePage() {
  const { place, status, locate, choose } = usePlace();
  const [{ text, added, offer, answer, radius }, update] = useOffer();
  const isAiOffered = useIsAiOffered();
  const isWide = useMediaQuery(WIDE);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState(null); // { part, message }, see OfferForm. Or 'place'
  const [notUnderstood, setNotUnderstood] = useState(false);
  const [active, setActive] = useState(null); // the item that is pointed at
  const lastQuestion = useRef(0);

  const column = useStickyColumn();
  const placeBox = useRef(null);
  const understood = useRef(null);
  const understoodHeading = useRef(null);
  const results = useRef(null);

  const shown = offer ?? (isAiOffered ? null : EMPTY_OFFER);
  const { matches, error: matchesError, isLoading, retry } = useMatches(
    place && shown
      ? { ...toRequest(shown), lng: place.lng, lat: place.lat, radius: Number(radius) }
      : null,
  );
  const items = shown?.items ?? NONE;
  const words = useMemo(() => findWords(text, items), [text, items]);

  // What is there now has been read. Then the button to send it goes
  const isAnswered = Boolean(offer) && answer?.text === text;
  const needs = matches ? listNeedsNear(matches, radius) : NONE;

  // The button that was pressed goes: "Use my location", "Change place", and
  // "Find who needs it"
  useLostFocus(placeBox, Boolean(place));
  useLostFocus(placeBox, !place);
  useLostFocus(understoodHeading, isAnswered);

  // With a sentence from the home page, only the place is missing
  const [isPlaceNext] = useState(useNavigationType() === 'PUSH' && text.trim() && !place);
  useEffect(() => {
    if (!isPlaceNext) return undefined;
    // After the heading, which gets the focus on every new page
    const frame = requestAnimationFrame(() => document.getElementById('give-place')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isPlaceNext]);

  // Leaving the page
  useEffect(() => () => { lastQuestion.current += 1; }, []);

  /** What people have was compared with what is needed around the old place. */
  const forgetAnswer = () => {
    lastQuestion.current += 1;
    setIsReading(false);
    setError(null);
    setNotUnderstood(false);
    update({ offer: null, answer: null });
  };

  const changeOffer = (changes) => {
    setError(null);
    setNotUnderstood(false);
    update({ offer: { ...shown, ...changes } });
  };
  const addItem = (item) => changeOffer(withItem(shown, item));

  /** From the list next to or below the form: the next step is to say how many. */
  const addNeed = (item) => {
    addItem(item);
    requestAnimationFrame(() => {
      [...understood.current.querySelectorAll('[data-slot="quantity-field"]')].at(-1)
        ?.querySelector('input').focus();
    });
  };

  /** From the list of what people ask for: shows where the words went. */
  const changeAdded = (next) => {
    setError(null);
    update(next);
    if (next.added.length > added.length) {
      outlineBriefly(document.getElementById('give-text'));
    }
  };

  const ask = async () => {
    // One after the other, from top to bottom
    if (!place) {
      setError({
        part: 'place',
        message: 'Say where you are first, so that we can find campaigns near you.',
      });
      document.getElementById('give-place').focus();
      return;
    }
    const problem = getTextError(text);
    if (problem) {
      setError({ part: 'text', message: problem });
      document.getElementById('give-text').focus();
      return;
    }

    lastQuestion.current += 1;
    const thisQuestion = lastQuestion.current;
    const isWanted = () => lastQuestion.current === thisQuestion;
    setIsReading(true);
    setError(null);
    setNotUnderstood(false);
    try {
      const { data } = await readOffer({ text, lng: place.lng, lat: place.lat });
      if (!isWanted()) return;
      const hasFound = !isEmpty(data.offer);
      update({ offer: toOffer(data.offer), answer: { text, hasFound } });
      setNotUnderstood(!hasFound);
      if (!isWide) {
        requestAnimationFrame(() => understood.current?.scrollIntoView({ block: 'nearest' }));
      }
    } catch (err) {
      if (!isWanted()) return;
      setError({ part: 'answer', message: err.message });
      // So that they can choose from the list
      update({ offer: offer ?? EMPTY_OFFER });
    } finally {
      if (isWanted()) setIsReading(false);
    }
  };

  const placeField = (
    // The line with "Change" is higher than its text
    <div ref={placeBox} tabIndex={-1} className={cn('rounded-sm', place && '-mt-2')}>
      {place ? (
        <ChosenPlace place={place} isShort onChange={() => { forgetAnswer(); choose(null); }} />
      ) : (
        <PlaceField
          status={status}
          error={error?.part === 'place' && error.message}
          onLocate={() => { setError(null); locate(); }}
          onChoose={(next) => { setError(null); choose(next); }}
        />
      )}
    </div>
  );

  const hasResults = Boolean(place && shown);
  const isNothingListed = hasResults && matches && isEmpty(shown) && needs.length === 0;

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold md:text-4xl">What can you give?</h1>
      <p className="mt-1 text-muted-foreground">Say what you have, and see who needs it near you.</p>

      <div className="mt-6 grid gap-8 min-[60rem]:grid-cols-[24rem_minmax(0,1fr)] min-[60rem]:gap-10 min-[75rem]:grid-cols-[26rem_minmax(0,1fr)]">
        <div ref={column} className={cn('flex min-w-0 flex-col gap-4 self-start', STICKY_COLUMN)}>
          <div className="rounded-xl border border-border bg-card p-5">
            {isAiOffered ? (
              <OfferForm
                text={text}
                error={error}
                isReading={isReading}
                isAnswered={isAnswered}
                hasExamples={!offer || isEmpty(offer)}
                links={{ words, active, onActivate: setActive }}
                onText={(value) => { setError(null); update({ text: value }); }}
                onSubmit={ask}
              >
                {placeField}
              </OfferForm>
            ) : (
              <>
                {placeField}
                {!place && (
                  <p id="give-note" className="mt-3 text-xs text-muted-foreground">
                    Your location isn&apos;t saved.
                  </p>
                )}
              </>
            )}

            {hasResults && (
              <UnderstoodOffer
                ref={understood}
                headingRef={understoodHeading}
                // Not when there was nothing to read, or nothing in it
                title={answer?.hasFound ? 'We understood' : 'What you can give'}
                offer={shown}
                wanted={matches?.wanted ?? NONE}
                active={active}
                onActivate={setActive}
                onChange={changeOffer}
                onAdd={addItem}
              >
                {notUnderstood && (
                  <Notice title="We couldn't find anything to give in your text">
                    Say what you have, such as &quot;10 blankets&quot;, or choose from the list.
                  </Notice>
                )}
              </UnderstoodOffer>
            )}
          </div>

          {hasResults && matches && !isNothingListed && (
            <JumpButton
              section={results}
              target={results}
              // Its place is where the matches start, and not a gap before them
              className="mt-0 -mb-18.25 md:-mx-9 md:px-9 min-[60rem]:hidden"
            >
              {describeJump(countMatches(matches), needs)}
            </JumpButton>
          )}
        </div>

        <div
          ref={results}
          {...((hasResults || isReading) && { role: 'group', 'aria-label': 'Results' })}
          tabIndex={-1}
          className="min-w-0 scroll-mt-20 outline-none"
        >
          {!hasResults && !isReading && (
            <AskedFor
              place={place}
              text={text}
              added={added}
              onChange={changeAdded}
            />
          )}
          {isNothingListed && (
            <div className="max-[60rem]:hidden">
              <p className="py-1.75 text-xl font-semibold">Campaigns that need it will be listed here</p>
              <p className="text-sm text-muted-foreground">
                Say what you have and where you are. The nearest come first.
              </p>
            </div>
          )}
          {!hasResults && isReading && <CardsLoading />}
          {hasResults && (
            <OfferMatches
              offer={shown}
              matches={matches}
              needs={needs}
              answer={answer}
              error={matchesError}
              isLoading={isLoading || isReading}
              radius={radius}
              onRadius={(value) => update({ radius: value })}
              onRetry={retry}
              onAdd={addNeed}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default GivePage;
