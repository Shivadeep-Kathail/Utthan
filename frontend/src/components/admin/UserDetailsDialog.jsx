import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { StatusTag } from '@/components/ui/status-tag';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import {
  ROLES, USER_ACTIONS, getUserActions,
} from '@/components/admin/userActions';
import { formatDateTime } from '@/utils/format';
import { getUser } from '@/api/admin.api';

const ACTIVITY_LABELS = {
  campaigns: 'Campaigns',
  donations: 'Donations',
  pledges: 'Goods pledges',
  participations: 'Joined campaigns',
};

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </dt>
      <dd className="text-sm break-words text-foreground">{value}</dd>
    </div>
  );
}

/** "23 Dec 2026, 8:30 pm by Asha", or "by the user" */
function describeDeactivation({ _id, deletedAt, deletedBy }) {
  const when = formatDateTime(deletedAt);
  if (!deletedBy) return when;
  return `${when} by ${deletedBy._id === _id ? 'the user' : deletedBy.name}`;
}

/**
 * One user's details, what they have done on the site, and every action an
 * admin can take, with the reason when one isn't allowed.
 */
function UserDetailsDialog({ userId, onClose, onAction }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let ignore = false;
    getUser(userId)
      .then(({ data }) => { if (!ignore) setDetails(data); })
      .catch((err) => { if (!ignore) setError(err); });
    return () => { ignore = true; };
  }, [userId]);

  const user = details?.user;
  const actions = user ? getUserActions(user, details.activity) : [];
  const blockers = actions.filter(({ blocker }) => blocker);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>User details</DialogTitle>
          <DialogDescription>
            Account information and activity on Utthan.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p className="py-6 text-center text-sm text-destructive" role="alert">
            {error.message}
          </p>
        )}
        {!user && !error && (
          <div className="flex justify-center py-10">
            <Spinner size="lg" />
          </div>
        )}
        {user && (
          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <h3 className="text-lg font-semibold break-words text-foreground">
                {user.name}
              </h3>
              <div className="flex flex-wrap gap-2">
                <Badge variant={ROLES[user.role].variant}>
                  {ROLES[user.role].label}
                </Badge>
                <StatusTag tone={user.isDeleted ? 'error' : 'success'}>
                  {user.isDeleted ? 'Deactivated' : 'Active'}
                </StatusTag>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Email" value={user.email} />
              <Field label="Phone" value={user.phone ?? '—'} />
              <Field label="Joined" value={formatDateTime(user.createdAt)} />
              {user.isDeleted && (
                <Field label="Deactivated" value={describeDeactivation(user)} />
              )}
            </dl>

            <dl className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 sm:grid-cols-4">
              {Object.entries(ACTIVITY_LABELS).map(([key, label]) => (
                <Field key={key} label={label} value={details.activity[key]} />
              ))}
            </dl>

            {blockers.map(({ name, blocker }) => (
              <p key={name} className="text-sm text-muted-foreground">
                {blocker}
              </p>
            ))}
          </div>
        )}

        <DialogFooter className="sticky -bottom-5 flex-row flex-wrap justify-end bg-popover">
          {actions.map(({ name, blocker }) => (
            <Button
              key={name}
              variant={USER_ACTIONS[name].look ? 'outline' : 'default'}
              disabled={blocker !== null}
              onClick={() => onAction(user, name)}
            >
              {USER_ACTIONS[name].label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { UserDetailsDialog };
