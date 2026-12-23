import { useCallback, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Shield, ListChecks, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { AdminStats } from '@/components/admin/AdminStats';
import { cn } from '@/lib/utils';

const ADMIN_NAV = [
  { to: '/admin/campaigns', label: 'Campaigns', icon: ListChecks },
  { to: '/admin/users', label: 'Users', icon: Users, adminOnly: true },
];

/**
 * Admin layout — shared header, numbers and sub-navigation, with <Outlet /> for
 * child routes. They get a function to call after changing something, which
 * loads the numbers again: `const refreshStats = useOutletContext();`
 */
function AdminLayout() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const links = ADMIN_NAV.filter((link) => isAdmin || !link.adminOnly);

  const [statsKey, setStatsKey] = useState(0);
  const refreshStats = useCallback(() => setStatsKey((key) => key + 1), []);

  return (
    <section className="space-y-6 py-8">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Shield className="size-5 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Admin Panel
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Campaign moderation and user management.'
              : 'Campaign moderation.'}
          </p>
        </div>
      </div>

      <AdminStats refreshKey={statsKey} />

      {/* Sub-navigation */}
      <nav className="flex gap-1 border-b border-border" aria-label="Admin navigation">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={false}
            className={({ isActive }) =>
              cn(
                'relative inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'text-primary after:absolute after:inset-x-0 after:bottom-[-1px] after:h-0.5 after:bg-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )
            }
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>

      <Outlet context={refreshStats} />
    </section>
  );
}

export default AdminLayout;
