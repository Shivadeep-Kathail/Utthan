import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { getMyDonations } from '@/api/donations.api';
import { PledgeCards } from '@/components/campaigns/MyPledges';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { CampaignLink } from '@/components/dashboard/CampaignLink';
import { Loaded, ROWS } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';
import { useList } from '@/hooks/useList';
import { cn } from '@/lib/utils';
import { getDonationStatus, getTotalGiven } from '@/utils/donations';
import { formatCurrency, formatDate } from '@/utils/format';

const SHOWN_FIRST = 10;

const loadDonations = async () => (await getMyDonations()).data?.donations ?? [];

/**
 * What somebody gave: money as a table, and goods with how far each pledge is.
 * Each of the two is loaded, and can fail, by itself. `pledges` comes from
 * useList, because the overview needs it too.
 */
function MyDonationsTab({ pledges }) {
  const donations = useList(loadDonations);
  const total = getTotalGiven(donations.list ?? []);

  return (
    <div className="space-y-10">
      <section aria-labelledby="my-money">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 id="my-money" className="text-xl font-semibold">Money</h3>
          {total > 0 && (
            <p className="text-sm text-muted-foreground">
              Total donated: <strong className="text-foreground">{formatCurrency(total)}</strong>
            </p>
          )}
        </div>
        <Loaded source={donations} failed="Your donations couldn't be loaded">
          {(list) => (list.length === 0 ? (
            <EmptyState
              icon={TYPE_ICONS.fundraising}
              title="You haven't donated money yet"
              action={
                <Link
                  to="/campaigns?type=fundraising"
                  className={buttonVariants({ variant: 'outline' })}
                >
                  Find a fundraiser
                </Link>
              }
            >
              Every rupee you give is listed here, with the campaign it went to.
            </EmptyState>
          ) : (
            <LongList list={list} noun="donations">
              {(shown, items) => <Donations donations={shown} items={items} />}
            </LongList>
          ))}
        </Loaded>
      </section>

      <section aria-labelledby="my-goods">
        <h3 id="my-goods" className="mb-3 text-xl font-semibold">Goods</h3>
        <Loaded
          source={pledges}
          failed="Your pledges couldn't be loaded"
          skeleton={<CardsSkeleton />}
        >
          {(list) => (list.length === 0 ? (
            <EmptyState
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
          ) : (
            <LongList list={list} noun="pledges">
              {(shown, items) => (
                <PledgeCards
                  ref={items}
                  pledges={shown}
                  onChange={(changed) => {
                    if (!changed) pledges.reload();
                    else pledges.change((all) => all.map((one) => (one._id === changed._id ? changed : one)));
                  }}
                  renderAbove={({ campaign }) => (
                    <h4 className="mb-1 text-sm"><CampaignLink campaign={campaign} /></h4>
                  )}
                />
              )}
            </LongList>
          ))}
        </Loaded>
      </section>
    </div>
  );
}

/**
 * The newest ones first, and a button for all of them. `children` gets those
 * to show, and a ref for the element that has them. The button goes when it is
 * used, so the first of the others gets the focus.
 */
function LongList({ list, noun, children }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isShort = !isExpanded && list.length > SHOWN_FIRST;
  const items = useRef(null);
  useEffect(() => {
    if (isExpanded) items.current?.children[SHOWN_FIRST]?.focus();
  }, [isExpanded]);

  return (
    <>
      {children(isShort ? list.slice(0, SHOWN_FIRST) : list, items)}
      {isShort && (
        <Button variant="outline" className="mt-3" onClick={() => setIsExpanded(true)}>
          Show all {list.length} {noun}
        </Button>
      )}
    </>
  );
}

function CardsSkeleton() {
  return (
    <div className="appears-late grid gap-3 md:grid-cols-2" aria-busy="true">
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}

const CELL = 'md:px-4 md:py-3';

/**
 * A table from 768px on. On phones each donation is two lines: the campaign and
 * the amount, and below them the day and the status. With very large text, all
 * four are one below the other. The roles are written out, because a table that
 * is laid out differently may lose them.
 */
function Donations({ donations, items }) {
  return (
    <div className={ROWS}>
      <table role="table" className="w-full text-left text-sm max-md:block" aria-label="Your donations">
        <thead role="rowgroup" className="border-b border-border text-xs text-muted-foreground max-md:sr-only">
          <tr role="row">
            <th role="columnheader" scope="col" className={cn(CELL, 'w-full font-semibold')}>Campaign</th>
            <th role="columnheader" scope="col" className={cn(CELL, 'text-right font-semibold')}>Amount</th>
            <th role="columnheader" scope="col" className={cn(CELL, 'font-semibold')}>Date</th>
            <th role="columnheader" scope="col" className={cn(CELL, 'font-semibold')}>Status</th>
          </tr>
        </thead>
        <tbody ref={items} role="rowgroup" className="divide-y divide-border max-md:block">
          {donations.map((donation) => {
            const { label, tone } = getDonationStatus(donation);
            return (
              <tr
                key={donation._id}
                role="row"
                tabIndex={-1}
                className="focus-visible:-outline-offset-2 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-4 max-md:gap-y-1 max-md:p-4 max-[20rem]:grid-cols-1"
              >
                <td role="cell" className={CELL}><CampaignLink campaign={donation.campaign} /></td>
                <td role="cell" className={cn(CELL, 'text-right font-semibold whitespace-nowrap max-[20rem]:text-left')}>
                  {formatCurrency(donation.amount)}
                </td>
                <td role="cell" className={cn(CELL, 'whitespace-nowrap text-muted-foreground max-md:text-xs')}>
                  {formatDate(donation.paidAt ?? donation.createdAt)}
                </td>
                <td role="cell" className={cn(CELL, 'max-md:text-right max-[20rem]:text-left')}>
                  <StatusTag tone={tone}>{label}</StatusTag>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export { MyDonationsTab };
