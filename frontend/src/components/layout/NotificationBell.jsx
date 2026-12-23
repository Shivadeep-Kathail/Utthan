import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { useNotifications } from '@/context/notifications';

/**
 * Opens the notifications on the dashboard, and shows how many are unread. A
 * longer number would cover the bell. The dashboard has the exact one.
 */
function NotificationBell({ onClick }) {
  const { unread } = useNotifications();

  return (
    <Link
      to="/dashboard?tab=notifications"
      onClick={onClick}
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'relative' })}
    >
      <Bell className="size-4" aria-hidden="true" />
      {unread > 0 && (
        <span className="notification-badge" aria-hidden="true">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
}

export { NotificationBell };
