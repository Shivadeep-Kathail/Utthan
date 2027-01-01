import { useCallback } from 'react';
import { getUser } from '@/api/admin.api';
import { AccountState } from '@/components/admin/UserTable';
import { getUserActions, ROLES, USER_ACTIONS } from '@/components/admin/userActions';
import { Answer } from '@/components/create/Answer';
import { Loaded } from '@/components/dashboard/Rows';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useList } from '@/hooks/useList';
import { formatDateTime, formatNumber } from '@/utils/format';

const ACTIVITY_LABELS = {
  campaigns: 'Campaigns started',
  donations: 'Donations',
  pledges: 'Goods pledges',
  participations: 'Campaigns joined',
};

/** "23 Dec 2026, 8:30 pm by Asha", or "by the user" */
function describeDeactivation({ _id, deletedAt, deletedBy }) {
  const when = formatDateTime(deletedAt);
  if (!deletedBy) return when;
  return `${when} by ${deletedBy._id === _id ? 'the user' : deletedBy.name}`;
}

/** What is known about somebody. Of a deleted account, only the dates are left. */
function Account({ user }) {
  const joined = <Answer label="Joined">{formatDateTime(user.createdAt)}</Answer>;
  if (user.erasedAt) {
    return (
      <>
        {joined}
        <Answer label="Deleted">{formatDateTime(user.erasedAt)}</Answer>
      </>
    );
  }
  return (
    <>
      <Answer label="Email">{user.email}</Answer>
      <Answer label="Phone">{user.phone || '—'}</Answer>
      {joined}
      {user.isDeleted && <Answer label="Deactivated">{describeDeactivation(user)}</Answer>}
    </>
  );
}

/**
 * One user's details, what they have done on the site, and every action an
 * admin can take, with the reason when one isn't allowed. `user` comes from the
 * list, so their name is there at once.
 */
function UserDetailsDialog({ user, open, onOpenChange, onAction }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {user && <Details key={user._id} listed={user} onAction={onAction} />}
      </DialogContent>
    </Dialog>
  );
}

function Details({ listed, onAction }) {
  const { _id: id } = listed;
  const load = useCallback(async () => (await getUser(id)).data, [id]);
  const details = useList(load);
  const user = details.list?.user ?? listed;
  const actions = details.list ? getUserActions(user, { hasDetails: true }) : [];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="[overflow-wrap:anywhere]">{user.name}</DialogTitle>
        <DialogDescription className="flex flex-wrap items-center gap-2">
          <span>{ROLES[user.role].label}</span>
          <span aria-hidden="true">·</span>
          <AccountState user={user} />
        </DialogDescription>
      </DialogHeader>

      <Loaded
        source={details}
        failed="The details couldn't be loaded"
        skeleton={<Skeleton className="appears-late h-52 w-full" />}
      >
        {({ activity }) => (
          <div className="space-y-4 text-base">
            <dl className="space-y-2"><Account user={user} /></dl>
            <dl className="space-y-2 border-t border-border pt-4">
              {Object.entries(ACTIVITY_LABELS).map(([key, label]) => (
                <Answer key={key} label={label}>{formatNumber(activity[key])}</Answer>
              ))}
            </dl>
            {actions.filter(({ blocker }) => blocker).map(({ name, blocker }) => (
              <p key={name} className="border-t border-border pt-4 text-sm text-muted-foreground">
                {blocker}
              </p>
            ))}
          </div>
        )}
      </Loaded>

      {actions.length > 0 && (
        <DialogFooter className="sticky -bottom-5 bg-popover">
          {actions.map(({ name, blocker }) => (
            <Button
              key={name}
              variant="outline"
              disabled={blocker !== null}
              onClick={() => onAction(user, name)}
            >
              {USER_ACTIONS[name].label}
            </Button>
          ))}
        </DialogFooter>
      )}
    </>
  );
}

export { UserDetailsDialog };
