import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import {
  Bell, CheckCheck, CircleCheck, CircleX, Eye, Flag, Lock, Package, PackageCheck,
  PackageOpen, PackageX, Trash2, Trophy, UserPlus,
} from 'lucide-react';
import {
  clearNotifications, deleteNotification, getNotifications, markAllAsRead, markAsRead,
} from '@/api/notifications.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pager } from '@/components/admin/Pager';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useNotifications } from '@/context/notifications';
import { formatDateTime } from '@/utils/format';

const ICONS = {
  'campaign-approved': CircleCheck,
  'campaign-rejected': CircleX,
  'campaign-flagged': Flag,
  'campaign-reinstated': Eye,
  'campaign-closed': Lock,
  'goal-reached': Trophy,
  'donation-received': TYPE_ICONS.fundraising,
  'donation-confirmed': TYPE_ICONS.fundraising,
  'pledge-received': Package,
  'pledge-changed': Package,
  'pledge-cancelled': PackageX,
  'pledge-collected': PackageCheck,
  'pledge-released': PackageOpen,
  'participant-joined': UserPlus,
  'joined-campaign-closed': Lock,
};

// The API only accepts a limited number of requests
const MIN_INTERVAL = 10_000;

/** What happened to the user's campaigns, donations and pledges. */
function NotificationsTab() {
  const { unread, latest, track } = useNotifications();
  const { key: pageKey } = useLocation(); // new when the bell is pressed again
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  // Hidden at once, and also when an older answer still has them
  const [deleted, setDeleted] = useState(() => new Set());
  const [deletingCount, setDeletingCount] = useState(0); // not saved yet
  // The question before clearing all, about the ones there were at that moment
  const [question, setQuestion] = useState({ isOpen: false });
  const [isClearing, setIsClearing] = useState(false);
  const closeQuestion = () => setQuestion((current) => ({ ...current, isOpen: false }));
  const reload = useCallback(() => setRefreshKey((key) => key + 1), []);

  const lastLoad = useRef(0);
  const newestTime = useRef(null); // of the newest one that was on the screen
  const showResult = useCallback((response) => {
    setResult(response);
    if (response.page === 1) {
      newestTime.current = response.data.notifications[0]?.createdAt;
    }
  }, []);

  const loaded = result?.data.notifications ?? [];
  const shown = loaded.filter(({ _id }) => !deleted.has(_id));
  const hiddenCount = loaded.length - shown.length;
  const total = result ? result.total - hiddenCount : 0;

  // The old list stays until the new one is there
  useEffect(() => {
    let ignore = false;
    lastLoad.current = Date.now();
    setError(null);
    track(getNotifications(page))
      .then((response) => { if (!ignore) showResult(response); })
      .catch((err) => { if (!ignore) setError(err); });
    return () => { ignore = true; };
  }, [page, pageKey, refreshKey, track, showResult]);

  // A new one arrived, or some were deleted in another tab. On later pages a new
  // one has to wait, because it would move the rows while they are being read.
  const lastSeen = useRef(null);
  const first = shown[0]?._id ?? null;
  useEffect(() => {
    if (!result || !latest || lastSeen.current === latest) return undefined;
    const isChanged = page === 1
      ? first !== latest.newest || total !== latest.total
      : total > latest.total;
    if (!isChanged) return undefined;

    let ignore = false;
    const load = async () => {
      lastLoad.current = Date.now();
      try {
        const response = await track(getNotifications(page));
        if (!ignore) showResult(response);
      } catch {
        // The old list is still useful, and the bell shows that there is more
      }
      if (!ignore) lastSeen.current = latest;
    };
    const wait = lastLoad.current + MIN_INTERVAL - Date.now();
    // After deleting one here, the live connection needs a moment to say so too
    const timer = setTimeout(load, Math.max(wait, 500));
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [page, result, first, total, latest, track, showResult]);

  // After deleting, the ones from the next page move up. Wait a moment, because
  // people often delete several.
  const hasNextPage = result !== null && result.page < result.totalPages;
  useEffect(() => {
    if (hiddenCount === 0 || !hasNextPage) return undefined;
    const timer = setTimeout(reload, 1000);
    return () => clearTimeout(timer);
  }, [hiddenCount, hasNextPage, reload]);

  // Nothing is left on the last page. The page before is loaded once the last
  // one is really deleted, or it would still count it.
  const isPageEmpty =
    result?.page === page && shown.length === 0 && deletingCount === 0;
  useEffect(() => {
    if (isPageEmpty && page > 1) setPage(page - 1);
  }, [isPageEmpty, page]);

  /** Show the notifications that `matches` accepts as read. */
  const showAsRead = (matches) => {
    const readAt = new Date().toISOString();
    setResult((current) => ({
      ...current,
      data: {
        ...current.data,
        notifications: current.data.notifications.map((notification) =>
          !notification.readAt && matches(notification)
            ? { ...notification, readAt }
            : notification,
        ),
      },
    }));
  };

  const handleMark = async (event, { _id }) => {
    // The button disappears, so keep the keyboard's place in the list
    event.currentTarget.closest('li').focus();
    showAsRead((notification) => notification._id === _id);
    try {
      await track(markAsRead(_id));
    } catch (err) {
      toast.error(err.message);
      reload();
    }
  };

  const handleMarkAll = async () => {
    setIsMarkingAll(true);
    try {
      await track(markAllAsRead());
      showAsRead(() => true);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleDelete = async (event, { _id }) => {
    // The next one moves up, so the second click of a double click would
    // delete that one too
    if (event.detail > 1) return;

    // Keep the keyboard's place in the list
    const row = event.currentTarget.closest('li');
    const next = row.nextElementSibling ?? row.previousElementSibling;
    (next ?? row.closest('[role="tabpanel"]')).focus();

    setDeleted((ids) => new Set(ids).add(_id));
    setDeletingCount((count) => count + 1);
    try {
      await track(deleteNotification(_id));
    } catch (err) {
      if (err.status === 404) return; // already deleted in another tab
      setDeleted((ids) => new Set([...ids].filter((id) => id !== _id)));
      toast.error(err.message);
    } finally {
      setDeletingCount((count) => count - 1);
    }
  };

  const handleAsk = (event) => {
    const panel = event.currentTarget.closest('[role="tabpanel"]');
    setQuestion({ isOpen: true, until: newestTime.current, total, panel });
  };

  const handleClear = async () => {
    setIsClearing(true);
    try {
      await track(clearNotifications(question.until));
      question.panel.focus(); // the button disappears with the list
      // One that came in after the question was asked is still there
      const cleared = loaded.filter(({ createdAt }) => createdAt <= question.until);
      setDeleted((ids) => new Set([...ids, ...cleared.map(({ _id }) => _id)]));
      setPage(1);
      reload();
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setIsClearing(false);
      closeQuestion();
    }
  };

  const handleOpen = (event, { _id, readAt }) => {
    // The second click of a double click on "Mark as read" lands here, because
    // that button is gone after the first
    if (event.detail > 1) {
      event.preventDefault();
      return;
    }
    // The user is on their way to another page. If this fails, the
    // notification only stays unread.
    if (!readAt) track(markAsRead(_id)).catch(() => {});
  };

  if (error) {
    return (
      <div
        className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-8"
        role="alert"
      >
        <p className="text-sm text-destructive">{error.message}</p>
        <Button variant="outline" size="sm" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }

  // Also while the page that was emptied is loaded again
  if (!result || (shown.length === 0 && total > 0)) {
    return (
      <div className="notifications" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="notification">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-full max-w-96" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (shown.length === 0) {
    return (
      <div className="my-campaigns-empty">
        <div className="my-campaigns-empty-icon">
          <Bell className="size-8 text-muted-foreground/50" aria-hidden="true" />
        </div>
        <p className="max-w-sm text-center text-sm text-muted-foreground">
          No notifications. You will hear about your campaigns, donations, pledges and
          the campaigns you join here.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="text-sm text-muted-foreground" role="status">
          {unread > 0 ? `${unread} unread` : 'You have read everything'}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={unread === 0}
            loading={isMarkingAll}
            onClick={handleMarkAll}
          >
            <CheckCheck className="size-4" aria-hidden="true" />
            Mark all as read
          </Button>
          <Button variant="outline" size="sm" onClick={handleAsk}>
            <Trash2 className="size-4" aria-hidden="true" />
            Clear all
          </Button>
        </div>
      </div>

      <ul className="notifications" aria-label="Notifications">
        {shown.map((notification) => (
          <Notification
            key={notification._id}
            notification={notification}
            onOpen={handleOpen}
            onMark={handleMark}
            onDelete={handleDelete}
          />
        ))}
      </ul>

      {result.totalPages > 1 && (
        <Pager
          page={result.page}
          totalPages={result.totalPages}
          total={total}
          noun="notification"
          onChange={setPage}
        />
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Notifications are kept for 90 days.
      </p>

      <ConfirmDialog
        open={question.isOpen}
        onOpenChange={(open) => { if (!open) closeQuestion(); }}
        title="Clear all notifications?"
        description="They are deleted on all your devices, and you can't get them back. Your campaigns, donations and pledges stay as they are."
        subject={{ label: 'Notifications', name: question.total }}
        confirmLabel="Clear all"
        look="destructive"
        loading={isClearing}
        onConfirm={handleClear}
      />
    </>
  );
}

function Notification({ notification, onOpen, onMark, onDelete }) {
  const { type, title, text, link, readAt, createdAt } = notification;
  const Icon = ICONS[type] ?? Bell;
  // Never "in 2 minutes", when the clock of this device is behind
  const time = Math.min(new Date(createdAt), Date.now());

  return (
    <li className={`notification ${readAt ? '' : 'notification--unread'}`} tabIndex={-1}>
      <span className="notification-icon" aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <div className="notification-body">
        <p className="notification-title">
          {link ? (
            <Link
              to={link}
              className="notification-link"
              onClick={(event) => onOpen(event, notification)}
            >
              {title}
            </Link>
          ) : (
            title
          )}
          {!readAt && <span className="sr-only"> (unread)</span>}
        </p>
        <p className="notification-text">{text}</p>
        <time dateTime={createdAt} title={formatDateTime(createdAt)} className="notification-time">
          {formatDistanceToNow(time, { addSuffix: true })}
        </time>
      </div>
      {!readAt && (
        <Button
          variant="ghost"
          size="sm"
          className="notification-mark"
          aria-label={`Mark as read: ${title}`}
          onClick={(event) => onMark(event, notification)}
        >
          Mark as read
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        className="notification-delete"
        aria-label={`Delete: ${title}`}
        onClick={(event) => onDelete(event, notification)}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

export { NotificationsTab };
