import { Eye } from 'lucide-react';
import { DotsMenu } from '@/components/admin/DotsMenu';
import { getUserActions, ROLES, USER_ACTIONS } from '@/components/admin/userActions';
import { ROWS } from '@/components/dashboard/Rows';
import { Badge } from '@/components/ui/badge';
import { MenuItem } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';
import { cn } from '@/lib/utils';
import { formatDate } from '@/utils/format';

/** Whether somebody can log in. Only the exception stands out. */
function AccountState({ user }) {
  if (user.erasedAt) return <StatusTag>Deleted</StatusTag>;
  if (user.isDeleted) return <StatusTag tone="error">Deactivated</StatusTag>;
  return <span className="text-muted-foreground">Active</span>;
}

/** Everything that can be done with a user, and why something can't be. */
function ActionMenu({ user, onDetails, onAction }) {
  return (
    // The page finds it by this id
    <DotsMenu label={`Actions for ${user.name}`} data-menu-of={user._id}>
      <MenuItem onClick={onDetails}>
        <Eye aria-hidden="true" />
        Details
      </MenuItem>
      {getUserActions(user).map(({ name, blocker }) => {
        const { icon: Icon, label } = USER_ACTIONS[name];
        return (
          <MenuItem key={name} disabled={blocker !== null} onClick={() => onAction(name)}>
            <Icon aria-hidden="true" />
            <span className={cn(blocker && 'py-1.5')}>
              {label}
              {blocker && <span className="block text-xs">{blocker}</span>}
            </span>
          </MenuItem>
        );
      })}
    </DotsMenu>
  );
}

const CELL = 'md:px-4 md:py-3';

// The widths of the columns are fixed, so they are spread evenly and stay where
// they are when other users are listed
const COLUMNS = [
  { name: 'User', width: 'w-[30%]' },
  { name: 'Role', width: 'w-[18%]' },
  { name: 'Account', width: 'w-[21%]' },
  { name: 'Joined', width: 'w-[17%]' },
  { name: 'Actions', width: 'w-[14%]', isHidden: true },
];

/**
 * The users as a table, from 768px on. On phones each one has the name with the
 * menu beside it, and then the rest in one line. The roles are written out,
 * because a table that is laid out differently may lose them.
 *
 * `onDetails` and `onAction` get the user, and `onAction` also the name of one
 * of USER_ACTIONS.
 */
function UserTable({ users, myId, onDetails, onAction }) {
  return (
    <div className={ROWS}>
      <table role="table" className="w-full table-fixed text-left text-sm max-md:block" aria-label="Users">
        <thead role="rowgroup" className="border-b border-border text-xs text-muted-foreground max-md:sr-only">
          <tr role="row">
            {COLUMNS.map(({ name, width, isHidden }) => (
              <th key={name} role="columnheader" scope="col" className={cn(CELL, width, 'font-semibold')}>
                <span className={cn(isHidden && 'sr-only')}>{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-border max-md:block">
          {users.map((user) => (
            <tr
              key={user._id}
              role="row"
              // `before` ends the first line on phones
              className="max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:p-4 max-md:before:order-2 max-md:before:basis-full max-md:before:content-['']"
            >
              <td role="cell" className={cn(CELL, 'min-w-0 [overflow-wrap:anywhere] max-md:order-1 max-md:flex-1')}>
                <p className="flex flex-wrap items-center gap-x-2 text-base font-semibold">
                  <span className="min-w-0">{user.name}</span>
                  {user._id === myId && <Badge variant="outline">You</Badge>}
                </p>
                <p className="text-muted-foreground">
                  {/* The address of an erased account is made up */}
                  {user.erasedAt ? `Deleted on ${formatDate(user.erasedAt)}` : user.email}
                </p>
              </td>
              <td
                role="cell"
                className={cn(
                  CELL, 'max-md:order-3',
                  user.role === 'user' ? 'text-muted-foreground' : 'font-semibold',
                )}
              >
                {ROLES[user.role].label}
              </td>
              <td role="cell" className={cn(CELL, 'max-md:order-3')}><AccountState user={user} /></td>
              <td role="cell" className={cn(CELL, 'whitespace-nowrap text-muted-foreground max-md:order-3')}>
                <span className="md:hidden">Joined </span>
                {formatDate(user.createdAt)}
              </td>
              <td role="cell" className={cn(CELL, 'max-md:order-1 max-md:self-start md:pl-0 md:text-right')}>
                {/* Not for your own account: you could lock yourself out */}
                {user._id === myId ? (
                  <span className="sr-only">No actions for your own account</span>
                ) : (
                  <ActionMenu
                    user={user}
                    onDetails={() => onDetails(user)}
                    onAction={(name) => onAction(user, name)}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UserTableSkeleton() {
  return (
    <div className={cn(ROWS, 'appears-late')} aria-busy="true">
      {[1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex items-center justify-between gap-4 p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-3/5 max-w-60" />
            <Skeleton className="h-4 w-4/5 max-w-72" />
          </div>
          <Skeleton className="size-11" />
        </div>
      ))}
    </div>
  );
}

export { AccountState, UserTable, UserTableSkeleton };
