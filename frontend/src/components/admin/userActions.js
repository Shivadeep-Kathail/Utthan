import { UserCog, UserX, RotateCcw, Eraser } from 'lucide-react';
import {
  changeUserRole, deactivateUser, recoverUser, permanentlyDeleteUser,
} from '@/api/admin.api';

/** Role → label and what it allows. */
export const ROLES = {
  user: { label: 'User', description: 'Can start and support campaigns.' },
  moderator: { label: 'Moderator', description: 'Can also review campaigns.' },
  admin: { label: 'Admin', description: 'Can also manage users and see payout details.' },
};

/** What the list can be filtered by. '' is for all of them. */
export const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  ...Object.entries(ROLES).map(([value, { label }]) => ({ value, label })),
];
export const STATE_OPTIONS = [
  { value: '', label: 'All accounts' },
  { value: 'active', label: 'Active' },
  { value: 'deactivated', label: 'Deactivated' },
];

/**
 * What an admin can do to a user. The backend enforces the same rules
 * (backend/services/userLifecycle.js), so this only decides which buttons to
 * show and what they say. `look` is for the last button, see ConfirmDialog.
 */
export const USER_ACTIONS = {
  role: {
    label: 'Change role',
    icon: UserCog,
    question: 'Change role',
    description: 'The new role applies right away.',
    done: 'Role changed.',
    run: (user, role) => changeUserRole(user._id, role),
  },
  deactivate: {
    label: 'Deactivate',
    icon: UserX,
    look: 'strong',
    question: 'Deactivate this account?',
    description:
      'They will be logged out and unable to log in. Their live campaigns will be flagged, their open pledges cancelled, and their places in campaigns freed. You can recover the account later, but not the pledges and places.',
    done: 'User deactivated.',
    run: (user) => deactivateUser(user._id),
  },
  recover: {
    label: 'Recover',
    icon: RotateCcw,
    question: 'Recover this account?',
    description:
      'They will be able to log in again. Flagged campaigns stay flagged until a moderator reinstates them.',
    done: 'User recovered.',
    run: (user) => recoverUser(user._id),
  },
  purge: {
    label: 'Delete permanently',
    icon: Eraser,
    look: 'destructive',
    typeToConfirm: 'DELETE',
    question: 'Delete this account permanently?',
    description:
      'The account will be erased from the database. This cannot be undone.',
    done: 'User permanently deleted.',
    run: (user) => permanentlyDeleteUser(user._id),
  },
};

const getPurgeBlocker = (user, activity) => {
  if (user.role === 'admin') {
    return 'Admins can’t be deleted permanently. Recover the account and change its role first.';
  }
  if (Object.values(activity).some((count) => count > 0)) {
    return 'This user has history on Utthan, so their record must be kept.';
  }
  return null;
};

/**
 * The actions for this user, as [{ name, blocker }]. `blocker` says why the
 * action isn't allowed, or is null when it is.
 *
 * Deleting permanently depends on the user's activity, so it is only included
 * when that is known (in the details dialog).
 */
export function getUserActions(user, activity) {
  if (!user.isDeleted) {
    return [
      { name: 'role', blocker: null },
      {
        name: 'deactivate',
        blocker:
          user.role === 'admin'
            ? 'Admins can’t be deactivated. Change their role first.'
            : null,
      },
    ];
  }
  return [
    { name: 'recover', blocker: null },
    ...(activity
      ? [{ name: 'purge', blocker: getPurgeBlocker(user, activity) }]
      : []),
  ];
}
