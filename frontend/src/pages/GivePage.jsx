import { useCallback, useEffect, useRef, useState } from 'react';
import { getAiStatus } from '@/api/ai.api';
import { findMatches, readOffer } from '@/api/offers.api';
import { ChosenPlace, PlacePicker, RadiusSelect } from '@/components/campaigns/PlacePicker';
import { PageError } from '@/components/feedback/PageError';
import { OfferForm } from '@/components/give/OfferForm';
import { CardsLoading, OfferMatches } from '@/components/give/OfferMatches';
import { UnderstoodOffer } from '@/components/give/UnderstoodOffer';
import { useOffer } from '@/hooks/useOffer';
import { usePlace } from '@/hooks/usePlace';
import { EMPTY_OFFER, isEmpty, toOffer, toRequest, withItem } from '@/utils/offers';
import { LARGEST_RADIUS } from '@/utils/radius';

const MIN_LENGTH = 3;
// So that typing "25" doesn't search for 2 first
const PAUSE = 400;

/** Whether the server can read sentences. True until it says otherwise. */
function useIsAiOffered() {
  const [isOffered, setIsOffered] = useState(true);
  useEffect(() => {
    let ignore = false;
    getAiStatus()
      .then(({ data }) => { if (!ignore) setIsOffered(data.readOffers); })
      .catch(() => { if (!ignore) setIsOffered(false); });
    return () => { ignore = true; };
  }, []);
  return isOffered;
}

/**
 * The campaigns for an offer, loaded again when it changes. `request` is null
 * as long as there is nothing to look for.
 *
 * While newer ones are on their way, `matches` are still the last ones.
 */
function useMatches(request) {
  // As text, because the object is a new one every time
  const wanted = request && JSON.stringify(request);
  const [answer, setAnswer] = useState({}); // to what was wanted: data or error
  const [attempt, setAttempt] = useState(0);
  const isFirst = useRef(true);

  useEffect(() => {
    if (!wanted) {
      isFirst.current = true;
      setAnswer({});
      return undefined;
    }
    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await findMatches(JSON.parse(wanted));
        if (!ignore) setAnswer({ wanted, data });
      } catch (error) {
        if (!ignore) setAnswer({ wanted, error });
      }
      isFirst.current = false;
    }, isFirst.current ? 0 : PAUSE);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [wanted, attempt]);

  const retry = useCallback(() => {
    isFirst.current = true;
    setAnswer({});
    setAttempt((number) => number + 1);
  }, []);

  const isLoading = wanted !== null && answer.wanted !== wanted;
  return { matches: answer.data, error: isLoading ? null : answer.error, isLoading, retry };
}

/**
 * "What can you give?": somebody says what they have, and sees who needs it
 * nearby. The AI only reads the sentence. Without it, people choose from the
 * list of what campaigns need, and the rest of the page is the same.
 */
function GivePage() {
  const { place, status, locate, choose } = usePlace();
  const [{ text, offer, radius }, update] = useOffer();
  const isAiOffered = useIsAiOffered();
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState('');
  const [notUnderstood, setNotUnderstood] = useState(false);
  const lastQuestion = useRef(0);
  const results = useRef(null);

  const shown = offer ?? (isAiOffered ? null : EMPTY_OFFER);
  const { matches, error: matchesError, isLoading, retry } = useMatches(
    place && shown
      ? { ...toRequest(shown), lng: place.lng, lat: place.lat, radius: Number(radius) }
      : null,
  );

  // Leaving the page
  useEffect(() => () => { lastQuestion.current += 1; }, []);

  /** What people have was compared with what is needed around the old place. */
  const forgetAnswer = () => {
    lastQuestion.current += 1;
    setIsReading(false);
    setError('');
    setNotUnderstood(false);
    update({ offer: null });
  };

  const changeOffer = (changes) => {
    setNotUnderstood(false);
    update({ offer: { ...shown, ...changes } });
  };
  const addItem = (item) => changeOffer(withItem(shown, item));

  const ask = async () => {
    if (text.trim().length < MIN_LENGTH) {
      setError('Write what you have first, such as "10 blankets".');
      return;
    }
    if (!place) {
      setError('Say where you are first, so that we can find campaigns near you.');
      return;
    }

    lastQuestion.current += 1;
    const thisQuestion = lastQuestion.current;
    const isWanted = () => lastQuestion.current === thisQuestion;
    setIsReading(true);
    setError('');
    setNotUnderstood(false);
    try {
      const { data } = await readOffer({ text, lng: place.lng, lat: place.lat });
      if (!isWanted()) return;
      update({ offer: toOffer(data.offer) });
      setNotUnderstood(isEmpty(data.offer));
      // On a phone, the answer is below the screen
      requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'nearest' }));
    } catch (err) {
      if (!isWanted()) return;
      setError(err.message);
      // So that they can choose from the list
      update({ offer: offer ?? EMPTY_OFFER });
    } finally {
      if (isWanted()) setIsReading(false);
    }
  };

  const placeField = place ? (
    <div className="give-place">
      <ChosenPlace place={place} onChange={() => { forgetAnswer(); choose(null); }} />
      <RadiusSelect value={radius} onChange={(value) => update({ radius: value })} />
    </div>
  ) : (
    <PlacePicker
      title="Where are you?"
      status={status}
      onLocate={() => { setError(''); locate(); }}
      onChoose={(next) => { setError(''); choose(next); }}
      buttonVariant="outline"
      className="give-picker"
    />
  );

  return (
    <div className="give-page">
      <div className="campaigns-page-header">
        <div>
          <h1 className="campaigns-page-title">What can you give?</h1>
          <p className="campaigns-page-subtitle">
            Say what you have, and see who needs it near you.
          </p>
        </div>
      </div>

      {isAiOffered ? (
        <OfferForm
          text={text}
          error={error}
          isReading={isReading}
          onText={(value) => { setError(''); update({ text: value }); }}
          onSubmit={ask}
        >
          {placeField}
        </OfferForm>
      ) : (
        <div className="give-form">{placeField}</div>
      )}

      {place && shown && (
        <div ref={results} className="give-results" aria-busy={isLoading}>
          {notUnderstood && (
            <p role="status" className="give-hint">
              We couldn&apos;t find anything to give in your text. Say what you have, such as
              &quot;10 blankets&quot;, or choose from the list.
            </p>
          )}
          <UnderstoodOffer
            offer={shown}
            wanted={matches?.wanted ?? []}
            onChange={changeOffer}
            onAdd={addItem}
          />
          {matchesError && <PageError error={matchesError} onRetry={retry} />}
          {!matches && isLoading && (
            <CardsLoading />
          )}
          {matches && (
            <OfferMatches
              offer={shown}
              matches={matches}
              isLoading={isLoading}
              radius={radius}
              onWiden={() => update({ radius: LARGEST_RADIUS })}
              onAdd={addItem}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default GivePage;
