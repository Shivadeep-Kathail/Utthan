import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Eye, Search } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import * as adminApi from '@/api/admin.api';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { PageError } from '@/components/feedback/PageError';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pager } from '@/components/admin/Pager';
import { UserDetailsDialog } from '@/components/admin/UserDetailsDialog';
import {
  ROLES, USER_ACTIONS, getUserActions,
} from '@/components/admin/userActions';
import { formatDate } from '@/utils/format';

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  ...Object.entries(ROLES).map(([value, { label }]) => ({ value, label })),
];
const STATE_OPTIONS = [
  { value: '', label: 'All accounts' },
  { value: 'active', label: 'Active' },
  { value: 'deactivated', label: 'Deactivated' },
];

const COLUMNS = ['User', 'Role', 'Account', 'Joined'];
const PAGE_LIMIT = 25;
const SEARCH_DELAY = 300;

// The table scrolls sideways on narrow screens. The actions stay in view.
const ACTIONS_CELL = 'sticky right-0 border-l border-border bg-background lg:border-l-0';

/** A filter from the URL, or '' when it isn't one of the options. */
const readOption = (params, name, options) => {
  const value = params.get(name) ?? '';
  return options.some((option) => option.value === value) ? value : '';
};

/**
 * Admin user management. Admins only (see the router).
 *
 * The search, filters and page are kept in the URL, so they survive a reload
 * and logging in again.
 */
function AdminUsersPage() {
  const { user: me } = useAuth();
  const refreshStats = useOutletContext();

  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const role = readOption(params, 'role', ROLE_OPTIONS);
  const state = readOption(params, 'state', STATE_OPTIONS);
  const pageNumber = Number(params.get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;

  const [refreshKey, setRefreshKey] = useState(0);
  const [list, setList] = useState({ users: [], total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // The action being confirmed: { name, user }
  const [confirming, setConfirming] = useState(null);
  const [newRole, setNewRole] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const [detailsId, setDetailsId] = useState(null);

  // Deactivating someone flags their campaigns, so the numbers change too
  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
    refreshStats();
  }, [refreshStats]);

  /** Change the URL. Anything other than a page change goes back to page 1. */
  const updateParams = useCallback((changes) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries({ page: '', ...changes }).forEach(([name, value]) => {
          if (value) next.set(name, value);
          else next.delete(name);
        });
        return next;
      },
      { replace: true },
    );
  }, [setParams]);

  // When the filters change before a response arrives, that response is
  // ignored so it can't overwrite newer rows.
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);

    adminApi
      .getUsers({
        page,
        limit: PAGE_LIMIT,
        ...(search && { search }),
        ...(role && { role }),
        ...(state && { state }),
      })
      .then(({ data, total, totalPages }) => {
        if (ignore) return;
        if (page > 1 && page > totalPages) {
          // The last row of this page is gone
          updateParams({ page: totalPages > 1 ? String(totalPages) : '' });
          return;
        }
        setList({ users: data.users, total, totalPages });
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        setError(err);
        setLoading(false);
      });

    return () => { ignore = true; };
  }, [search, role, state, page, refreshKey, updateParams]);

  const askToConfirm = (user, name) => {
    setDetailsId(null);
    setNewRole('');
    setConfirming({ user, name });
  };

  const runAction = async () => {
    const { user, name } = confirming;
    setActionLoading(true);
    try {
      await USER_ACTIONS[name].run(user, newRole);
      toast.success(USER_ACTIONS[name].done);
      setConfirming(null);
      refresh();
    } catch (err) {
      toast.error(err.message || 'Action failed.');
      // Someone else changed or removed them, so the list is out of date.
      // After any other error the dialog stays open to try again.
      if (err.status === 409 || err.status === 404) {
        setConfirming(null);
        refresh();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const hasFilters = Boolean(search || role || state);
  const action = confirming && USER_ACTIONS[confirming.name];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={search}
          onChange={(value) => updateParams({ search: value })}
        />
        <FilterSelect
          label="Filter by role"
          options={ROLE_OPTIONS}
          value={role}
          onChange={(value) => updateParams({ role: value })}
        />
        <FilterSelect
          label="Filter by account state"
          options={STATE_OPTIONS}
          value={state}
          onChange={(value) => updateParams({ state: value })}
        />
        {hasFilters && (
          <Button
            variant="ghost"
            onClick={() => updateParams({ search: '', role: '', state: '' })}
          >
            Clear filters
          </Button>
        )}
      </div>

      <div aria-busy={loading}>
        {error ? (
          <PageError error={error} onRetry={refresh} />
        ) : loading ? (
          <UserTable>
            <SkeletonRows />
          </UserTable>
        ) : list.users.length === 0 ? (
          <div className="flex min-h-[30vh] items-center justify-center rounded-lg border border-dashed border-border p-8">
            <p className="text-sm text-muted-foreground">
              {hasFilters ? 'No users match these filters.' : 'No users yet.'}
            </p>
          </div>
        ) : (
          <>
            <UserTable>
              {list.users.map((user) => (
                <UserRow
                  key={user._id}
                  user={user}
                  isMe={user._id === me?._id}
                  onAction={askToConfirm}
                  onDetails={() => setDetailsId(user._id)}
                />
              ))}
            </UserTable>
            <Pager
              page={page}
              totalPages={list.totalPages}
              total={list.total}
              noun="user"
              onChange={(next) => updateParams({ page: String(next) })}
            />
          </>
        )}
      </div>

      {confirming && (
        <ConfirmDialog
          key={`${confirming.user._id}-${confirming.name}`}
          open
          onOpenChange={(open) => {
            if (!open && !actionLoading) setConfirming(null);
          }}
          title={action.label}
          description={action.description}
          subject={{
            label: 'User',
            name: `${confirming.user.name} (${confirming.user.email})`,
          }}
          confirmLabel={action.label}
          destructive={action.destructive}
          typeToConfirm={action.typeToConfirm}
          disabled={confirming.name === 'role' && !newRole}
          loading={actionLoading}
          onConfirm={runAction}
        >
          {confirming.name === 'role' && (
            <RolePicker
              current={confirming.user.role}
              value={newRole}
              onChange={setNewRole}
              disabled={actionLoading}
            />
          )}
        </ConfirmDialog>
      )}

      {detailsId && (
        <UserDetailsDialog
          userId={detailsId}
          onClose={() => setDetailsId(null)}
          onAction={askToConfirm}
        />
      )}
    </div>
  );
}

/** Search field that waits for a pause in typing before searching. */
function SearchBox({ value, onChange }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const timer = useRef(null);

  // The search was changed somewhere else, e.g. by "Clear filters"
  useEffect(() => {
    if (value === sent.current) return;
    clearTimeout(timer.current);
    sent.current = value;
    setText(value);
  }, [value]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (event) => {
    const next = event.target.value;
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      sent.current = next.trim();
      onChange(sent.current);
    }, SEARCH_DELAY);
  };

  return (
    <div className="relative w-full sm:w-64">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        className="pl-8"
        placeholder="Search name or email"
        aria-label="Search users by name or email"
        maxLength={100}
        value={text}
        onChange={handleChange}
      />
    </div>
  );
}

function FilterSelect({ label, options, value, onChange }) {
  return (
    <Select items={options} value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-32" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Radio buttons for the new role. The current one can't be picked. */
function RolePicker({ current, value, onChange, disabled }) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">New role</legend>
      {Object.entries(ROLES).map(([role, { label, description }]) => (
        <label
          key={role}
          className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5 has-disabled:cursor-not-allowed has-disabled:opacity-60"
        >
          <input
            type="radio"
            name="new-role"
            value={role}
            checked={value === role}
            disabled={role === current}
            onChange={() => onChange(role)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            <span className="font-medium text-foreground">
              {label}
              {role === current && ' (current)'}
            </span>
            <span className="block text-xs text-muted-foreground">
              {description}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Table frame shared by the rows and the loading skeleton */
function UserTable({ children }) {
  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            {COLUMNS.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
            <TableHead className={cn(ACTIONS_CELL, 'text-right')}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  );
}

function UserRow({ user, isMe, onAction, onDetails }) {
  const role = ROLES[user.role];

  return (
    <TableRow>
      <TableCell className="max-w-36 sm:max-w-xs">
        <p className="flex items-center gap-2 font-medium">
          <span className="truncate" title={user.name}>{user.name}</span>
          {isMe && <Badge variant="outline">You</Badge>}
        </p>
        <p className="truncate text-xs text-muted-foreground" title={user.email}>
          {user.email}
        </p>
      </TableCell>
      <TableCell>
        <Badge variant={role.variant}>{role.label}</Badge>
      </TableCell>
      <TableCell>
        <Badge variant={user.isDeleted ? 'destructive' : 'success'}>
          {user.isDeleted ? 'Deactivated' : 'Active'}
        </Badge>
      </TableCell>
      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
        {formatDate(user.createdAt)}
      </TableCell>
      <TableCell className={ACTIONS_CELL}>
        {/* Your own row has no actions: they could lock you out */}
        {!isMe && (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onDetails}
              title="Details"
              aria-label={`Details of ${user.name}`}
            >
              <Eye className="size-4" />
            </Button>
            {getUserActions(user).map(({ name, blocker }) => {
              const { icon: Icon, label, destructive } = USER_ACTIONS[name];
              return (
                // A disabled button shows no tooltip, so the wrapper has it
                <span key={name} title={blocker ?? label}>
                  <Button
                    variant={destructive ? 'destructive' : 'ghost'}
                    size="icon-sm"
                    disabled={blocker !== null}
                    onClick={() => onAction(user, name)}
                    aria-label={`${label}: ${user.name}${blocker ? `. ${blocker}` : ''}`}
                  >
                    <Icon className="size-4" />
                  </Button>
                </span>
              );
            })}
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

/** Rows shown while loading */
function SkeletonRows() {
  return Array.from({ length: 5 }, (_, row) => (
    <TableRow key={row}>
      {Array.from({ length: COLUMNS.length + 1 }, (_, cell) => (
        <TableCell key={cell}>
          <Skeleton className="h-4 w-full" />
        </TableCell>
      ))}
    </TableRow>
  ));
}

export default AdminUsersPage;
