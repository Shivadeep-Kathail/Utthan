import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import {
  Bell, CheckCheck, CircleCheck, CircleX, Eye, Flag, Heart, Lock, Package, PackageCheck,
  PackageX, Trophy, UserPlus,
} from 'lucide-react';
import { getNotifications, markAllAsRead, markAsRead } from '@/api/notifications.api';
import { Pager } from '@/components/admin/Pager';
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
  'donation-received': Heart,
  'donation-confirmed': Heart,
  'pledge-received': Package,
  'pledge-cancelled': PackageX,
  'pledge-collected': PackageCheck,
  'participant-joined': UserPlus,
  'joined-campaign-closed': Lock,
};

// The API only accepts a limited number of requests
const MIN_INTERVAL = 10_000;

/** What happened to the user's campaigns, donations and pledges. */
function NotificationsTab() {
  const { unread, newest, track } = useNotifications();
  const { key: pageKey } = useLocation(); // new when the bell is pressed again
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const reload = useCallback(() => setRefreshKey((key) => key + 1), []);

  const lastLoad = useRef(0);

  // The old list stays until the new one is there
  useEffect(() => {
    let ignore = false;
    lastLoad.current = Date.now();
    setError(null);
    track(getNotifications(page))
      .then((response) => { if (!ignore) setResult(response); })
      .catch((err) => { if (!ignore) setError(err); });
    return () => { ignore = true; };
  }, [page, pageKey, refreshKey, track]);

  // A new one arrived while the first page is open
  const lastSeen = useRef(null);
  const first = result?.data.notifications[0]?._id;
  useEffect(() => {
    const isShown = first === newest || lastSeen.current === newest;
    if (page !== 1 || !result || !newest || isShown) return undefined;

    let ignore = false;
    const load = async () => {
      lastLoad.current = Date.now();
      try {
        const response = await track(getNotifications(1));
        if (!ignore) setResult(response);
      } catch {
        // The old list is still useful, and the bell shows that there is more
      }
      if (!ignore) lastSeen.current = newest;
    };
    const wait = lastLoad.current + MIN_INTERVAL - Date.now();
    const timer = setTimeout(load, Math.max(wait, 0));
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [page, result, first, newest, track]);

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

  if (!result) {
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

  const { total, totalPages, data: { notifications } } = result;
  if (total === 0) {
    return (
      <div className="my-campaigns-empty">
        <div className="my-campaigns-empty-icon">
          <Bell className="size-8 text-muted-foreground/50" aria-hidden="true" />
        </div>
        <p className="max-w-sm text-center text-sm text-muted-foreground">
          Nothing yet. You will hear about your campaigns, donations, pledges and the
          campaigns you join here.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">
          {unread > 0 ? `${unread} unread` : 'You have read everything'}
        </p>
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
      </div>

      <ul className="notifications" aria-label="Notifications">
        {notifications.map((notification) => (
          <Notification
            key={notification._id}
            notification={notification}
            onOpen={handleOpen}
            onMark={handleMark}
          />
        ))}
      </ul>

      {totalPages > 1 && (
        <Pager
          page={result.page}
          totalPages={totalPages}
          total={total}
          noun="notification"
          onChange={setPage}
        />
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Notifications are kept for 90 days.
      </p>
    </>
  );
}

function Notification({ notification, onOpen, onMark }) {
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
    </li>
  );
}

export { NotificationsTab };
