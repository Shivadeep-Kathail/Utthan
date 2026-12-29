import { LayoutDashboard, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { MenuButton, MenuLink } from '@/components/layout/MenuItem';
import { ThemeButton } from '@/components/layout/ThemeButton';
import { Avatar } from '@/components/ui/avatar';
import { useAuth } from '@/context/AuthContext';

const LINKS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/profile', label: 'Profile', icon: UserRound },
  { to: '/admin', label: 'Admin', icon: ShieldCheck, roles: ['admin', 'moderator'] },
];

/**
 * Everything about the account of somebody who is logged in. The same in the
 * menu on desktop and in the drawer on phones. `onClose` closes that menu.
 */
function AccountLinks({ onClose }) {
  const { user, logout } = useAuth();

  const handleLogout = async () => {
    onClose();
    try {
      await logout();
    } catch (err) {
      toast.error(`You are still logged in. ${err.message}`);
    }
  };

  return (
    <>
      {/* Below each other when very large text needs the room */}
      <div className="flex items-start gap-3 px-3 py-2 max-[12rem]:flex-col max-[12rem]:gap-2">
        <Avatar name={user.name} className="mt-0.5 size-10" />
        <div className="min-w-0 max-w-full text-sm [overflow-wrap:anywhere]">
          <p className="font-semibold">{user.name}</p>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <ul>
        {LINKS.filter(({ roles }) => !roles || roles.includes(user.role)).map(
          ({ to, label, icon }) => (
            <li key={to}><MenuLink to={to} icon={icon}>{label}</MenuLink></li>
          ),
        )}
      </ul>
      <div className="mt-2 border-t border-border pt-2">
        <ThemeButton isInMenu />
        <MenuButton icon={LogOut} onClick={handleLogout}>Log out</MenuButton>
      </div>
    </>
  );
}

export { AccountLinks };
