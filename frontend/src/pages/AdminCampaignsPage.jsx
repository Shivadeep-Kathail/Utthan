import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleCheck, Inbox } from 'lucide-react';
import { getCampaignCounts } from '@/api/admin.api';
import { CampaignQueue, QueueSkeleton } from '@/components/admin/CampaignQueue';
import { CampaignReview } from '@/components/admin/CampaignReview';
import { CampaignSteps } from '@/components/admin/CampaignSteps';
import { Pager } from '@/components/admin/Pager';
import { StatusDrawer, StatusTabs } from '@/components/admin/StatusTabs';
import { ListError } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Dialog } from '@/components/ui/dialog';
import { SidePanelContent } from '@/components/ui/side-panel';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useHeld } from '@/hooks/useHeld';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { useReviewQueue } from '@/hooks/useReviewQueue';
import { readOption, readPage, useUrlFilters } from '@/hooks/useUrlFilters';
import { isFocusLost } from '@/utils/focus';

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'closed', label: 'Closed' },
  { value: 'deleted', label: 'Deleted' },
  { value: 'all', label: 'All' },
];
const FIRST = TABS[0].value;

const COLUMNS =
  'min-[60rem]:grid min-[60rem]:grid-cols-[22rem_minmax(0,42rem)] min-[60rem]:items-start min-[60rem]:gap-16 min-[75rem]:gap-24';

/**
 * The review queue: the campaigns of a tab, and everything about the open one.
 * After a decision the next one opens, so nobody goes back to the list.
 *
 * From 960px on both are beside each other. Below that the review is in a panel
 * over the list, and the tabs are in a drawer. The tab and the page are in the
 * address.
 */
function AdminCampaignsPage() {
  const isWide = useMediaQuery(WIDE);
  const [params, updateParams] = useUrlFilters();
  const status = readOption(params, 'status', TABS) || FIRST;
  const openTab = (next) => updateParams({ status: next === FIRST ? '' : next });

  // The numbers on the tabs are only a hint, so failures stay quiet. Another key
  // loads them again
  const [numbersKey, setNumbersKey] = useState(0);
  const refreshNumbers = () => setNumbersKey((key) => key + 1);
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let ignore = false;
    getCampaignCounts()
      .then(({ data }) => { if (!ignore) setCounts(data.counts); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [status, numbersKey]);

  const turnTo = useCallback(
    (page) => updateParams({ page: page > 1 ? String(page) : '' }),
    [updateParams],
  );
  const queue = useReviewQueue({
    status,
    page: readPage(params),
    onPageChange: turnTo,
    opensFirst: isWide,
    onSettled: refreshNumbers,
  });
  const { list, rows, campaign, visit } = queue;

  // While the panel closes, its campaign is still in it
  const shown = useHeld(campaign, campaign === null);

  const isEmpty = list.found !== null && rows.length === 0;
  const isDone = isEmpty && campaign === null;
  const panel = useRef(null);
  useEffect(() => {
    // The last one was decided, and its buttons have gone with it. A tab that was
    // empty from the start leaves the focus alone
    if (isDone && visit > 0 && isFocusLost()) panel.current?.focus({ preventScroll: true });
  }, [isDone, visit]);

  // The other tabs already say it
  const hasStatus = status === 'all';
  const steps = {
    position: queue.position,
    total: queue.total,
    goPrevious: queue.goPrevious,
    goNext: queue.goNext,
  };
  const review = shown && (
    <CampaignReview
      // Opened again, it is loaded again
      key={`${shown._id}/${visit}`}
      campaign={shown}
      steps={steps}
      hasStatus={hasStatus}
      takesFocus={visit > 0}
      isInPanel={!isWide}
      onDecided={(name, decided) =>
        queue.settle(decided, { leaves: status !== 'all' || name === 'purge' })}
      onOutdated={() => {
        list.reload();
        refreshNumbers();
      }}
    />
  );

  return (
    <Tabs value={status} onValueChange={openTab}>
      {isWide ? (
        <StatusTabs options={TABS} counts={counts} />
      ) : (
        <StatusDrawer
          options={TABS}
          counts={counts}
          value={status}
          total={list.found && !list.error && !queue.isSwitching ? queue.total : null}
          onChange={openTab}
        />
      )}

      {/* Without tabs it is a part of the page like any other */}
      <TabsContent
        ref={panel}
        value={status}
        {...(!isWide && {
          role: 'region',
          'aria-label': `${TABS.find(({ value }) => value === status).label} campaigns`,
        })}
        className="dims-while-busy text-base"
        aria-busy={list.found !== null && queue.isSwitching && !list.error}
      >
        {list.error && (
          <ListError title="The campaigns couldn't be loaded" source={list} />
        )}
        {!list.error && list.found === null && <QueueSkeleton className={COLUMNS} />}
        {!list.error && isDone && <NothingHere status={status} />}
        {!list.error && (rows.length > 0 || (isWide && campaign)) && (
          <div className={COLUMNS}>
            {/* It stays on the screen beside a long review, and scrolls by itself */}
            <div className="min-[60rem]:sticky min-[60rem]:top-20 min-[60rem]:flex min-[60rem]:max-h-[calc(100dvh-6rem)] min-[60rem]:flex-col">
              {isEmpty && <NothingHere status={status} />}
              <CampaignQueue
                campaigns={rows}
                open={isWide ? campaign : null}
                leavingId={queue.leavingId}
                hasStatus={hasStatus}
                onOpen={queue.open}
                className="min-[60rem]:min-h-0 min-[60rem]:overflow-y-auto"
              />
              {queue.totalPages > 1 && (
                <Pager
                  page={readPage(params)}
                  totalPages={queue.totalPages}
                  total={queue.total}
                  noun="campaign"
                  onChange={turnTo}
                />
              )}
            </div>
            {isWide && campaign && (
              <section aria-label={`Review of ${campaign.title}`}>{review}</section>
            )}
          </div>
        )}
      </TabsContent>

      {!isWide && (
        <Dialog open={campaign !== null} onOpenChange={(open) => { if (!open) queue.close(); }}>
          <SidePanelContent
            title={shown?.title}
            beside={<CampaignSteps {...steps} className="max-sm:-ml-3" />}
            // Its row may have gone after a decision
            finalFocus={() =>
              panel.current.querySelector(`[data-campaign="${shown?._id}"]`) ?? panel.current}
          >
            {review}
          </SidePanelContent>
        </Dialog>
      )}
    </Tabs>
  );
}

function NothingHere({ status }) {
  if (status === 'pending') {
    return (
      <EmptyState icon={CircleCheck} title="Nothing waiting for review">
        New campaigns come here before everyone can see them.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={Inbox}
      title={status === 'all' ? 'No campaigns yet' : `No ${status} campaigns`}
    />
  );
}

export default AdminCampaignsPage;
