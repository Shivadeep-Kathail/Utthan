import { NavLink, Outlet } from 'react-router-dom';
import { Megaphone, Users } from 'lucide-react';
import { JOINED, JOINED_OPTION, JoinedLabel } from '@/components/ui/joined';
import { useAuth } from '@/context/AuthContext';
import { useRouteName } from '@/hooks/usePageChange';
import { cn } from '@/lib/utils';

const PAGES = [
  { to: '/admin/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/admin/users', label: 'Users', icon: Users },
];

/**
 * What the admin pages have in common: the heading, and beside it the links to
 * each other. On phones they are always below it, also when a short heading
 * leaves room for them. So they are at the same place on every admin page.
 */
function AdminLayout() {
  const { user } = useAuth();

  return (
    <div className="pt-2">
      <div className="flex flex-col items-start gap-x-6 gap-y-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-3xl font-semibold md:text-4xl">{useRouteName()}</h1>
        {/* Moderators have only one of them */}
        {user?.role === 'admin' && (
          <nav aria-label="Admin pages" className={cn(JOINED, 'inline-flex max-w-full shrink-0 flex-wrap')}>
            {PAGES.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={cn(
                  JOINED_OPTION,
                  'aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground',
                )}
              >
                <Icon aria-hidden="true" />
                <JoinedLabel text={label} />
              </NavLink>
            ))}
          </nav>
        )}
      </div>
      <Outlet />
    </div>
  );
}

export default AdminLayout;
