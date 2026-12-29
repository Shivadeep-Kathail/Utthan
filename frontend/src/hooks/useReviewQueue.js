import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminCampaigns } from '@/api/admin.api';
import { usePagedList } from '@/hooks/usePagedList';
import { waitForDialog } from '@/utils/motion';

const PAGE_LIMIT = 25;
const NONE = [];

/**
 * The campaigns of one tab, and which of them is open.
 *
 *   list        from usePagedList, and `rows`
 *   isSwitching another tab or page was chosen, and the old one is still there
 *   campaign    the open one as it is in the list, or null
 *   visit       another number each time somebody opens one. 0 when it opened
 *               by itself
 *   position    its place, from 1, or null when it isn't in the list any more
 *   leavingId   the one that is just leaving the list
 *   open(campaign), close()
 *   goNext, goPrevious   to the next page too. null at the end
 *   settle(campaign, { leaves })   after a decision: the next one opens, or the
 *               same one again when it stays in this tab
 *
 * With `opensFirst` there is always one open. `onSettled` is called when the
 * numbers on the page have changed.
 */
export function useReviewQueue({ status, page, onPageChange, opensFirst, onSettled }) {
  const load = useCallback(async () => {
    const { data, total, totalPages } =
      await getAdminCampaigns(status, { page, limit: PAGE_LIMIT });
    return { rows: data.campaigns, total, totalPages };
  }, [status, page]);
  const list = usePagedList(load, page, onPageChange);
  const { rows, total, totalPages, load: source } =
    list.found ?? { rows: NONE, total: 0, totalPages: 0, load: null };
  const isSwitching = source !== load;

  const [opened, setOpened] = useState({ source: null, campaign: null, index: 0, visit: 0 });
  // Another tab or page is there. Somebody who came to it with "next" or
  // "previous" goes on at its start or its end
  if (opened.source !== source) {
    const index = opened.goTo === 'last' ? rows.length - 1 : 0;
    const isAsked = Boolean(opened.goTo);
    setOpened({
      source,
      index,
      campaign: (isAsked || opensFirst) && rows[index] ? rows[index] : null,
      visit: isAsked ? opened.visit + 1 : 0,
    });
  }

  const campaign = opened.campaign ?? (opensFirst ? rows[0] : null) ?? null;
  const at = rows.findIndex(({ _id }) => _id === campaign?._id);
  // When somebody else has changed it, it may be gone from the list. Then the
  // next one is at its place
  const place = at === -1 ? Math.min(opened.index, rows.length) : at;

  const show = (next, index) =>
    setOpened((current) => ({ ...current, campaign: next, index, visit: current.visit + 1 }));

  const goTo = (index, start, nextPage) => {
    if (rows[index]) return () => show(rows[index], index);
    if (nextPage < 1 || nextPage > totalPages) return null;
    return () => {
      setOpened((current) => ({ ...current, goTo: start }));
      onPageChange(nextPage);
    };
  };

  const newestLoad = useRef(load);
  useEffect(() => { newestLoad.current = load; }, [load]);

  const [leavingId, setLeavingId] = useState(null);
  const settle = async (decided, { leaves }) => {
    if (leaves) setLeavingId(decided._id);
    await waitForDialog(); // it closes while the row fades out
    setLeavingId(null);
    const others = rows.filter(({ _id }) => _id !== decided._id);
    const index = leaves ? Math.max(Math.min(place, others.length - 1), 0) : place;
    const next = leaves ? others[index] ?? null : decided;
    // Not when another tab or page was chosen, even if its campaigns aren't there
    // yet
    if (newestLoad.current === source) show(next, index);
    if (leaves) list.change((all) => all.filter(({ _id }) => _id !== decided._id));
    list.reload();
    onSettled();
  };

  return {
    list,
    rows,
    total,
    totalPages,
    isSwitching,
    campaign,
    visit: opened.visit,
    position: at === -1 ? null : (page - 1) * PAGE_LIMIT + at + 1,
    leavingId,
    open: (chosen) => show(chosen, rows.indexOf(chosen)),
    close: () => setOpened((current) => ({ ...current, campaign: null })),
    goNext: isSwitching ? null : goTo(at === -1 ? place : at + 1, 'first', page + 1),
    goPrevious: isSwitching ? null : goTo(place - 1, 'last', page - 1),
    settle,
  };
}
