import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { getMyDonations } from '@/api/donations.api';
import { PledgeCards } from '@/components/campaigns/MyPledges';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { CampaignLink } from '@/components/dashboard/CampaignLink';
import {
  GiftAmount, GiftList, GiftListSkeleton, GiftRow, GiftStatus, MissedGifts,
} from '@/components/dashboard/GiftList';
import { Loaded } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { buttonVariants } from '@/components/ui/button';
import { useList } from '@/hooks/useList';
import {
  getAmountTone, getDonationStatus, getTotalGiven, isNotCompleted, listItems, PLEDGE_ENDINGS,
  PLEDGE_STATUS,
} from '@/utils/donations';
import { canTakeFocus } from '@/utils/focus';
import { formatCurrency, formatLongDate } from '@/utils/format';

const loadDonations = async () => (await getMyDonations()).data?.donations ?? [];
const isCollected = ({ status }) => status === 'collected';
const isWaiting = ({ status }) => status === 'pledged';

/**
 * What somebody gave, money and goods, beside each other where there is room.
 * Each of the two is loaded, and can fail, by itself. `pledges` comes from
 * useList, because the overview needs it too. `chosenId` is the pledge that a
 * notification is about.
 */
function MyDonationsTab({ pledges, chosenId }) {
  const donations = useList(loadDonations);
  const given = getTotalGiven(donations.list ?? []);
  const collected = pledges.list?.filter(isCollected).length ?? 0;

  return (
    <div className="grid grid-cols-1 items-start gap-7 min-[60rem]:grid-cols-2">
      <Panel id="my-money" title="Money" total={given > 0 && [formatCurrency(given), 'donated in total']}>
        <Loaded
          source={donations}
          failed="Your donations couldn't be loaded"
          skeleton={<GiftListSkeleton />}
        >
          {(list) => <Money list={list} />}
        </Loaded>
      </Panel>

      <Panel
        id="my-goods"
        title="Goods"
        total={collected > 0 && [collected, `${collected === 1 ? 'pledge' : 'pledges'} collected`]}
      >
        <Loaded
          source={pledges}
          failed="Your pledges couldn't be loaded"
          skeleton={<GiftListSkeleton />}
        >
          {(list) => (
            <Goods
              list={list}
              chosenId={chosenId}
              onChange={(changed) => {
                if (!changed) pledges.reload();
                else pledges.change((all) => all.map((one) => (one._id === changed._id ? changed : one)));
              }}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}

/** `total` is a number and what it counts, or nothing. */
function Panel({ id, title, total, children }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border bg-card p-4 max-[20rem]:px-2 md:p-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id={id} className="text-2xl font-semibold">{title}</h3>
        {total && (
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">{total[0]}</strong> {total[1]}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

// The panel already has a border
const EMPTY = 'border-0 px-0 py-6';

/**
 * To the page with the receipt of a gift. `gift` is what was given, for screen
 * readers: a campaign can be in the list more than once. The area around the
 * link can be hit too, so that it is large enough for a finger.
 */
function ReceiptLink({ to, campaign, gift }) {
  return (
    <p className="text-sm">
      <Link
        to={to}
        className="relative underline underline-offset-3 after:absolute after:-inset-x-2 after:-inset-y-2.5 hover:decoration-2"
      >
        Get receipt
        <span className="sr-only">
          {' '}for {campaign?.title ?? 'a campaign that no longer exists'}, {gift}
        </span>
      </Link>
    </p>
  );
}

// ── Money ──────────────────────────────────────────────────────

/** Payments that were never completed gave nothing, so they are only there on request. */
function Money({ list }) {
  const donations = list.filter((donation) => !isNotCompleted(donation));
  const others = list.filter(isNotCompleted);

  return (
    <>
      {donations.length === 0 ? (
        <EmptyState
          className={EMPTY}
          icon={TYPE_ICONS.fundraising}
          title="You haven't donated money yet"
          action={
            <Link to="/campaigns?type=fundraising" className={buttonVariants({ variant: 'outline' })}>
              Find a fundraiser
            </Link>
          }
        >
          Every rupee you give is listed here, with the campaign it went to.
        </EmptyState>
      ) : (
        <GiftList
          label="Your donations"
          gifts={donations}
          showAll={[donations.length, 'donations']}
        >
          {(donation) => <Donation key={donation._id} donation={donation} />}
        </GiftList>
      )}
      <MissedGifts gifts={others} noun="payment" missed="completed">
        {(donation) => <Donation key={donation._id} donation={donation} />}
      </MissedGifts>
    </>
  );
}

function Donation({ donation }) {
  const { _id, status, campaign, amount, paidAt, createdAt } = donation;
  return (
    <GiftRow
      name={<CampaignLink campaign={campaign} isQuiet />}
      details={formatLongDate(paidAt ?? createdAt)}
    >
      <GiftAmount tone={getAmountTone(donation)}>{formatCurrency(amount)}</GiftAmount>
      {status === 'captured' ? (
        <>
          <span className="sr-only">Paid</span>
          <ReceiptLink
            to={`/donations/${_id}/receipt`}
            campaign={campaign}
            gift={formatCurrency(amount)}
          />
        </>
      ) : (
        <GiftStatus status={getDonationStatus(donation)} />
      )}
    </GiftRow>
  );
}

// ── Goods ──────────────────────────────────────────────────────

/**
 * The pledges in three parts. First those that wait for the organiser, each with
 * its track. All of them are there, because they can still be cancelled. Then
 * what was collected, in a list like the one for money, and at the end those that
 * were cancelled or released, only on request. One that is finished while it is
 * on the screen moves to its part, and is seen there. So is the one with the
 * `chosenId`.
 */
function Goods({ list, chosenId, onChange }) {
  const waiting = list.filter(isWaiting);
  const collected = list.filter(isCollected);
  const others = list.filter((pledge) => !isWaiting(pledge) && !isCollected(pledge));

  // What has to be seen: the one that a notification is about, and then what just
  // went from those that wait to another part. Not what went before it, or that
  // would take the focus when its list opens again
  const ids = waiting.map(({ _id }) => _id);
  const [idsBefore, setIdsBefore] = useState(ids);
  const [needed, setNeeded] = useState([chosenId]);
  if (ids.join() !== idsBefore.join()) {
    const gone = idsBefore.filter((id) => !ids.includes(id));
    setIdsBefore(ids);
    // An older list may still have shown the chosen one as waiting, and others too
    if (gone.length > 0) setNeeded(gone.includes(chosenId) ? [chosenId] : gone);
  }
  const isNeeded = ({ _id }) => needed.includes(_id);

  const renderFinished = (pledge) => (
    <FinishedPledge key={pledge._id} pledge={pledge} isNeeded={isNeeded(pledge)} />
  );

  return (
    <>
      {waiting.length === 0 && collected.length === 0 && (
        <EmptyState
          className={EMPTY}
          icon={Package}
          title="You haven't pledged goods yet"
          action={
            <Link to="/give" className={buttonVariants({ variant: 'outline' })}>
              See who needs what you have
            </Link>
          }
        >
          Say what you have, and we show you campaigns nearby that need it.
        </EmptyState>
      )}
      {waiting.length > 0 && (
        <>
          <h4 className="text-base font-semibold">Waiting to be collected</h4>
          <PledgeCards
            isCompact
            pledges={waiting}
            onChange={onChange}
            renderAbove={({ campaign }) => (
              <h5 className="mb-0.5 text-sm">
                <CampaignLink campaign={campaign} className="font-normal" />
              </h5>
            )}
            renderBelow={() => (
              <p className="mt-2 text-xs text-muted-foreground">
                You can get a receipt once it&apos;s collected.
              </p>
            )}
          />
        </>
      )}
      {waiting.length > 0 && collected.length > 0 && (
        <h4 className="mb-3 border-t border-border pt-5 text-base font-semibold">Collected</h4>
      )}
      {collected.length > 0 && (
        <GiftList
          label="Your collected pledges"
          gifts={collected}
          showAll={[collected.length, 'pledges']}
          isNeeded={isNeeded}
        >
          {renderFinished}
        </GiftList>
      )}
      <MissedGifts gifts={others} noun="pledge" missed="collected" isNeeded={isNeeded}>
        {renderFinished}
      </MissedGifts>
    </>
  );
}

/**
 * A pledge that was collected, released or cancelled. For older ones it isn't
 * known when they were collected, so they say when they were pledged, like the
 * others. Only a released one says why, because the donor didn't do that. When
 * it `isNeeded`, the row takes the focus: what had it is gone, a button of those
 * that wait or the link in a notification.
 */
function FinishedPledge({ pledge, isNeeded }) {
  const { _id, status, items, campaign, createdAt, collectedAt } = pledge;
  const row = useRef(null);
  useEffect(() => {
    if (!isNeeded) return undefined;
    let nextTry;
    const takeFocus = () => {
      if (canTakeFocus(row.current)) row.current.focus();
      // The question is still closing, and has the focus until it is gone
      else if (document.activeElement.closest('[role="dialog"]')) nextTry = requestAnimationFrame(takeFocus);
    };
    takeFocus();
    return () => cancelAnimationFrame(nextTry);
  }, [isNeeded]);

  return (
    <GiftRow
      ref={row}
      name={listItems(items)}
      details={
        <>
          <p>
            <CampaignLink campaign={campaign} isQuiet />,{' '}
            {collectedAt ? 'Collected' : 'Pledged'}{' '}
            <span className="whitespace-nowrap max-[20rem]:whitespace-normal">
              {formatLongDate(collectedAt ?? createdAt)}
            </span>
          </p>
          {status === 'released' && <p>{PLEDGE_ENDINGS.released.donor}</p>}
        </>
      }
    >
      <GiftStatus status={PLEDGE_STATUS[status]} />
      {status === 'collected' && (
        <ReceiptLink
          to={`/goods-donations/${_id}/receipt`}
          campaign={campaign}
          gift={listItems(items)}
        />
      )}
    </GiftRow>
  );
}

export { MyDonationsTab };
