import { useCallback, useEffect, useRef, useState } from 'react';
import { SearchX } from 'lucide-react';
import { toast } from 'sonner';
import { getUsers } from '@/api/admin.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pager } from '@/components/admin/Pager';
import { RolePicker } from '@/components/admin/RolePicker';
import { UserDetailsDialog } from '@/components/admin/UserDetailsDialog';
import { UserFilters } from '@/components/admin/UserFilters';
import { UserTable, UserTableSkeleton } from '@/components/admin/UserTable';
import { ROLE_OPTIONS, STATE_OPTIONS, USER_ACTIONS } from '@/components/admin/userActions';
import { ListError } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { usePagedList } from '@/hooks/usePagedList';
import { useQuestion } from '@/hooks/useQuestion';
import { readOption, readPage, useUrlFilters } from '@/hooks/useUrlFilters';
import { isFocusLost } from '@/utils/focus';

const PAGE_LIMIT = 25;

/**
 * Admin user management. Admins only (see the router).
 *
 * The search, filters and page are kept in the URL, so they survive a reload
 * and logging in again.
 */
function AdminUsersPage() {
  const { user: me } = useAuth();

  const [params, updateParams] = useUrlFilters();
  const search = params.get('search') ?? '';
  const role = readOption(params, 'role', ROLE_OPTIONS);
  const state = readOption(params, 'state', STATE_OPTIONS);
  const page = readPage(params);

  const load = useCallback(async () => {
    const { data, total, totalPages } = await getUsers({
      page,
      limit: PAGE_LIMIT,
      ...(search && { search }),
      ...(role && { role }),
      ...(state && { state }),
    });
    return { rows: data.users, total, totalPages };
  }, [page, search, role, state]);
  const turnTo = useCallback(
    (next) => updateParams({ page: next > 1 ? String(next) : '' }),
    [updateParams],
  );
  const list = usePagedList(load, page, turnTo);

  const details = useQuestion(); // whose details are open
  const question = useQuestion(); // { name, user, index } of the action to confirm
  const { name, user, index } = question.about ?? {};
  const [newRole, setNewRole] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');

  const box = useRef(null);
  const findMenu = useCallback((id) => {
    const menus = [...box.current.querySelectorAll('[data-menu-of]')];
    return { menus, index: menus.findIndex((menu) => menu.dataset.menuOf === id) };
  }, []);

  const ask = (about, action) => {
    details.close();
    setNewRole('');
    setError('');
    question.ask({ user: about, name: action, index: findMenu(about._id).index });
  };

  const run = async () => {
    setIsSending(true);
    setError('');
    const refresh = () => {
      question.close();
      list.reload();
    };
    try {
      await USER_ACTIONS[name].run(user, newRole);
      toast.success(USER_ACTIONS[name].done);
      refresh();
      return true;
    } catch (err) {
      const message = err.message || 'Action failed.';
      if (err.status === 409 || err.status === 404) {
        // Somebody else has changed or removed them, so the list is out of date
        toast.error(message);
        refresh();
      } else {
        setError(message);
      }
      return false;
    } finally {
      setIsSending(false);
    }
  };

  // Afterwards the keyboard is at the menu of that user. They may have gone from
  // the list, for example when it only has active accounts. Then it is at the
  // next one. The list can be there before the dialog has closed, or after it
  const userId = user?._id;
  const findPlace = useCallback(() => {
    const { menus, index: now } = findMenu(userId);
    return menus[now] ?? menus[index] ?? menus.at(-1) ?? box.current;
  }, [findMenu, userId, index]);
  useEffect(() => {
    if (userId && !question.isOpen && isFocusLost()) findPlace().focus({ preventScroll: true });
  }, [list.found, userId, question.isOpen, findPlace]);

  const hasFilters = Boolean(search || role || state);
  const action = USER_ACTIONS[name];

  return (
    <div className="mt-6 space-y-4">
      <UserFilters search={search} role={role} state={state} onChange={updateParams} />

      <div
        ref={box}
        tabIndex={-1}
        className="dims-while-busy space-y-2 rounded-xl"
        aria-busy={list.isLoading && list.found !== null}
      >
        {list.error && <ListError title="The users couldn't be loaded" source={list} />}
        {!list.error && list.found === null && <UserTableSkeleton />}
        {!list.error && list.found?.rows.length === 0 && (
          <EmptyState icon={SearchX} title={hasFilters ? 'No users match these filters' : 'No users yet'} />
        )}
        {!list.error && list.found?.rows.length > 0 && (
          <>
            <UserTable
              users={list.found.rows}
              myId={me?._id}
              onDetails={details.ask}
              onAction={ask}
            />
            <Pager
              page={page}
              totalPages={list.found.totalPages}
              total={list.found.total}
              noun="user"
              onChange={turnTo}
            />
          </>
        )}
      </div>

      <UserDetailsDialog
        user={details.about}
        open={details.isOpen}
        onOpenChange={(open) => { if (!open) details.close(); }}
        onAction={ask}
      />

      {action && (
        <ConfirmDialog
          open={question.isOpen}
          onOpenChange={(open) => { if (!open) question.close(); }}
          title={action.question}
          description={action.description}
          subject={{ label: 'User', name: `${user.name} (${user.email})` }}
          confirmLabel={action.label}
          look={action.look}
          typeToConfirm={action.typeToConfirm}
          disabled={name === 'role' && !newRole}
          loading={isSending}
          error={error}
          finalFocus={findPlace}
          onConfirm={run}
        >
          {name === 'role' && (
            <RolePicker
              current={user.role}
              value={newRole}
              onChange={setNewRole}
              disabled={isSending}
            />
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}

export default AdminUsersPage;
