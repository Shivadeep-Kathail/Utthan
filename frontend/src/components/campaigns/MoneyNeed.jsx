import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IndianRupee } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useDonation } from '@/hooks/useDonation';
import { useGift } from '@/hooks/useGift';
import { goTo, useGiftLink } from '@/hooks/useGiftLink';
import { useHeld } from '@/hooks/useHeld';
import { useLostFocus } from '@/hooks/useLostFocus';
import {
  canStillGive, describeShare, getProgress, isNeedComplete, roundPercentage,
} from '@/utils/campaigns';
import { isDemo } from '@/utils/demo';
import { getAmountRemaining } from '@/utils/donations';
import { formatCurrency } from '@/utils/format';
import { readDonate, toDonateLink } from '@/utils/give';
import { toLogin } from '@/utils/login';
import { getTrackName } from '@/utils/ownGifts';
import { DonateDialog } from '@/components/campaigns/DonateDialog';
import { LiveNote } from '@/components/campaigns/LiveNote';
import { MyDonations } from '@/components/campaigns/MyDonations';
import { Complete, NeedRow, PANEL, PANEL_GRID, PANEL_OPENS } from '@/components/campaigns/NeedRow';
import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { Thanks } from '@/components/campaigns/Thanks';
import { FieldError } from '@/components/feedback/FieldError';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DigitsInput } from '@/components/ui/digits-input';

const PRESETS = [100, 500, 1000, 5000];

/**
 * The money that a campaign needs. "Donate money" opens a panel to choose an
 * amount, and then Razorpay's window. What happens in which order is in
 * useDonation.
 *
 * A link with ?donate= (see utils/give.js) comes with the panel open and the
 * amount filled in, also without a login. Then the button leads to the login,
 * and with such a link back here.
 *
 * - canTakePart:  whether this visitor may give at all. Their own campaign, or
 *                 one that has ended, only shows how far it is
 * - isOnly:       nothing else is asked for, so the panel is open from the start
 * - myGifts:      from useMyGifts
 * - onChoice:     told whether an amount is chosen, and not given yet
 *
 * The rest comes from useCampaign and the page, see useGift and useLiveNote.
 */
function MoneyNeed({
  campaign: latest, canTakePart, isOnly, myGifts, refresh, holdStatus, liveStart, onChoice,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const titleId = useId();
  const title = useRef(null);
  const button = useRef(null);
  const thanks = useRef(null);
  const [isOpen, setIsOpen] = useState(false);

  const gift = useGift({ campaign: latest, refresh, holdStatus });
  const { campaign } = gift;
  const donation = useDonation({
    campaign: latest,
    gift,
    onDonated: myGifts.addDonation,
    onDismissed: () => button.current?.focus(),
  });

  const raised = campaign.amountRaised ?? 0;
  const goal = campaign.amountNeeded ?? 0;
  const remaining = getAmountRemaining(campaign);
  const isActive = campaign.status === 'active';
  const isComplete = isNeedComplete(campaign, 'money') && !gift.isFilling;
  const canGive = canTakePart && (canStillGive(campaign, 'money') || gift.isFilling);
  const isAlwaysOpen = isOnly && isAuthenticated;
  const isFormShown = canGive && (isAlwaysOpen || isOpen);

  const isValid = donation.amount !== '' && !donation.amountError;
  const selected =
    isFormShown && (isValid || gift.state === 'sending') ? Number(donation.amount) : 0;
  useLostFocus(thanks, !isFormShown);
  const isChosen = selected > 0;
  useEffect(() => { onChoice(isChosen); }, [onChoice, isChosen]);

  useGiftLink('donate', canGive, (params) => {
    setIsOpen(true);
    donation.setAmount(readDonate(params));
    goTo(title);
  });

  const toggle = (event) => {
    // The second click of a double click would close it again
    if (event.detail > 1) return;
    if (!isAuthenticated && !isOpen) {
      navigate('/login', toLogin(campaign, 'donate money', location));
      return;
    }
    if (isOpen) donation.setAmount('');
    setIsOpen(!isOpen);
  };

  const headline = () => {
    if (isComplete) return <Complete />;
    if (!isActive) return `${formatCurrency(raised)} raised of ${formatCurrency(goal)}`;
    return `${formatCurrency(remaining)} to go`;
  };
  const percentage = `${roundPercentage(getProgress(campaign, 'money').percentage)}%`;
  const facts = () => {
    if (isComplete) return `${formatCurrency(raised)} raised`;
    if (raised === 0) return 'No gifts yet';
    if (!isActive) return percentage;
    return `${formatCurrency(raised)} raised of ${formatCurrency(goal)}, ${percentage}`;
  };

  return (
    <section ref={gift.box} aria-labelledby={titleId}>
      <NeedRow
        title="Money"
        titleId={titleId}
        titleRef={title}
        facts={facts()}
        headline={headline()}
        after={
          canGive
            ? selected > 0 && `${formatCurrency(Math.max(remaining - selected, 0))} after your donation`
            : undefined
        }
        track={
          <StitchTrack
            name={getTrackName(campaign, 'money')}
            need="money"
            goal={goal}
            given={raised}
            mine={canTakePart || myGifts.amount > 0 ? { given: myGifts.amount, selected } : undefined}
            format={formatCurrency}
            note={
              <LiveNote
                name={getTrackName(campaign, 'money')}
                total={latest.amountRaised ?? 0}
                start={liveStart}
                describe={(amount) => `${formatCurrency(amount)} just arrived`}
              />
            }
          />
        }
      >
        {canGive && !isAlwaysOpen && (
          <Button
            variant={isFormShown ? 'outline' : 'default'}
            aria-expanded={isAuthenticated || isOpen ? isFormShown : undefined}
            onClick={toggle}
            disabled={gift.state !== 'idle'}
          >
            Donate money
          </Button>
        )}
      </NeedRow>

      {(isFormShown || gift.thanks) && (
        <div className={cn(PANEL, '@container', !isAlwaysOpen && PANEL_OPENS)}>
          {isFormShown ? (
            <DonateForm
              donation={donation}
              remaining={remaining}
              goal={goal}
              givenSoFar={myGifts.amount}
              gift={gift}
              onLogin={isAuthenticated ? undefined : (amount) =>
                navigate('/login', toLogin(
                  campaign,
                  `donate ${formatCurrency(Number(amount))}`,
                  toDonateLink(campaign.slug, amount),
                ))}
              buttonRef={button}
              thanksRef={thanks}
            />
          ) : (
            <Thanks ref={thanks}>{gift.thanks}</Thanks>
          )}
        </div>
      )}

      <MyDonations donations={myGifts.donations} campaign={campaign} />

      <DonateDialog donation={donation} returnTo={button} />
    </section>
  );
}

/**
 * The amount to give, as one control: a field with the usual amounts behind it.
 * It stands on the same two columns as the row above and "Your donations".
 *
 * The line under it is never empty, so nothing moves: what comes next, what the
 * chosen amount means, what is wrong, or the thank-you.
 *
 * - remaining:  what the row above says, also while something is sent
 * - givenSoFar: by this visitor
 * - onLogin:    only without a login. Gets the amount, instead of a payment
 */
function DonateForm({
  donation, remaining, goal, givenSoFar, gift, onLogin, buttonRef, thanksRef,
}) {
  const { amount, setAmount, amountError, error, donate } = donation;
  const prepare = () => { if (!onLogin) donation.prepare(); };
  const { state, thanks } = gift;
  const id = useId();
  const field = useRef(null);
  const [isChecked, setIsChecked] = useState(false); // it was tried without one
  const isBusy = state !== 'idle';
  const problem = (amount !== '' || isChecked) && !isBusy ? amountError : '';
  const label = useHeld(
    amountError ? 'Donate' : `Donate ${formatCurrency(Number(amount))}`, isBusy,
  );
  const presets = PRESETS.filter((preset) => preset <= remaining);

  const change = (value) => {
    setAmount(value);
    setIsChecked(false);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isBusy) return;
    if (amountError) {
      setIsChecked(true);
      field.current.focus();
    } else if (onLogin) {
      onLogin(amount);
    } else {
      donate();
    }
  };

  const hint = () => {
    if (problem || error || thanks) return null;
    if (!amountError && onLogin) {
      return "You'll log in first, then come back here with the amount still filled in.";
    }
    if (!amountError) {
      const total = givenSoFar + Number(amount);
      return `You will have given ${formatCurrency(total)}, ${describeShare(total, goal)}.`;
    }
    return !isBusy && 'You pay in the Razorpay window that opens next.';
  };

  return (
    <form onSubmit={handleSubmit} noValidate className={PANEL_GRID}>
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5 @min-[55rem]:mb-0 @min-[55rem]:block">
        <label htmlFor={id} className="block text-base font-semibold">
          Amount in whole rupees
        </label>
        <p id={`${id}-range`} className="text-sm text-muted-foreground">Any amount from ₹1</p>
        {isDemo && <p id={`${id}-demo`} className="basis-full text-sm">Demo: no real money is taken.</p>}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1.5 @min-[35rem]:grid-cols-[minmax(0,1fr)_auto]">
        <div
          className={cn(
            'flex flex-col rounded-lg border-[1.5px] border-input transition-colors @min-[35rem]:flex-row',
            problem && 'border-destructive',
          )}
        >
          <div className="relative min-w-0 flex-1">
            <IndianRupee
              className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <DigitsInput
              ref={field}
              id={id}
              className="h-11.25 border-0 bg-transparent pl-9 text-lg font-semibold disabled:bg-transparent"
              value={amount}
              onFocus={prepare}
              onChange={(event) => change(event.target.value)}
              disabled={isBusy}
              aria-invalid={problem ? true : undefined}
              aria-describedby={`${id}-range ${isDemo ? `${id}-demo ` : ''}${id}-hint`}
            />
          </div>
          {presets.length > 0 && (
            <div
              role="group"
              aria-label="Usual amounts"
              // With very large text on a phone, two next to each other
              className="grid grid-cols-2 border-t border-border @min-[13rem]:flex @min-[35rem]:border-t-0"
            >
              {presets.map((preset) => (
                <div
                  key={preset}
                  className="flex-1 border-border last:odd:col-span-2 even:border-l @max-[13rem]:nth-[n+3]:border-t @min-[13rem]:not-first:border-l @min-[35rem]:border-l"
                >
                  <Button
                    variant="ghost"
                    aria-pressed={amount === String(preset)}
                    className="h-11.25 w-full border-0 px-1 focus-visible:z-10 @max-[7rem]:px-0 @max-[7rem]:text-sm aria-pressed:bg-accent aria-pressed:shadow-[inset_0_0_0_2px_var(--foreground)] @min-[35rem]:w-16 @min-[62.5rem]:w-20"
                    disabled={isBusy}
                    onClick={() => {
                      prepare();
                      change(String(preset));
                    }}
                  >
                    {formatCurrency(preset)}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div id={`${id}-hint`} className="min-h-[2lh] text-sm @min-[35rem]:col-span-2 @min-[35rem]:row-start-2 @min-[35rem]:min-h-[1lh]">
          <FieldError>{problem || error}</FieldError>
          {hint() && <p className="text-muted-foreground">{hint()}</p>}
          <Thanks ref={thanksRef}>{thanks}</Thanks>
        </div>

        <Button
          ref={buttonRef}
          type="submit"
          size="lg"
          state={state}
          sendingLabel="Opening payment…"
          className="w-full @min-[35rem]:col-start-2 @min-[35rem]:row-start-1 @min-[35rem]:w-auto"
        >
          {label}
        </Button>
      </div>
    </form>
  );
}

export { MoneyNeed };
