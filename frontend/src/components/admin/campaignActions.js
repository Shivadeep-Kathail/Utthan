import { CircleStop, Eraser, Trash2 } from 'lucide-react';
import { moderateCampaign, permanentlyDeleteCampaign } from '@/api/admin.api';

/**
 * What a moderator can do to a campaign. The backend enforces the same rules
 * (backend/services/campaignLifecycle.js), so this only decides which buttons
 * to show and what they say. `look` is for the last button, see ConfirmDialog,
 * and `shortcut` is the key that asks the question. One with an `icon` is used
 * least, so it is in the menu behind the others, see splitActions.
 */
export const ACTIONS = {
  approve: {
    label: 'Approve',
    shortcut: 'A',
    question: 'Approve this campaign?',
    description: 'The campaign will be visible to everyone.',
    done: 'Campaign approved.',
    run: (campaign) =>
      moderateCampaign(campaign._id, 'approve', {
        reviewedAt: campaign.updatedAt,
      }),
  },
  reject: {
    label: 'Reject',
    shortcut: 'R',
    look: 'strong',
    needsReason: true,
    question: 'Reject this campaign?',
    description:
      'The campaign stays hidden. Its creator can fix it and submit it again.',
    done: 'Campaign rejected.',
    run: (campaign, reason) =>
      moderateCampaign(campaign._id, 'reject', { reason }),
  },
  flag: {
    label: 'Flag',
    look: 'strong',
    needsReason: true,
    question: 'Flag this campaign?',
    description:
      'The campaign will be hidden from everyone until it is reinstated or rejected.',
    done: 'Campaign flagged.',
    run: (campaign, reason) =>
      moderateCampaign(campaign._id, 'flag', { reason }),
  },
  reinstate: {
    label: 'Reinstate',
    question: 'Reinstate this campaign?',
    description: 'The campaign will be active and visible to everyone again.',
    done: 'Campaign reinstated.',
    run: (campaign) =>
      moderateCampaign(campaign._id, 'reinstate', {
        reviewedAt: campaign.updatedAt,
      }),
  },
  close: {
    label: 'Close campaign',
    icon: CircleStop,
    look: 'strong',
    question: 'Close this campaign?',
    description:
      'The campaign stays visible but stops accepting contributions. This cannot be undone.',
    done: 'Campaign closed.',
    run: (campaign) => moderateCampaign(campaign._id, 'close'),
  },
  delete: {
    label: 'Delete',
    icon: Trash2,
    look: 'strong',
    question: 'Delete this campaign?',
    description:
      'The campaign will be hidden from everyone. You can restore it from the Deleted tab.',
    done: 'Campaign deleted.',
    run: (campaign) => moderateCampaign(campaign._id, 'soft-delete'),
  },
  restore: {
    label: 'Restore',
    question: 'Restore this campaign?',
    description: 'The campaign will go back to pending, to be reviewed again.',
    done: 'Campaign restored. It is now pending review.',
    run: (campaign) => moderateCampaign(campaign._id, 'restore'),
  },
  purge: {
    label: 'Delete permanently',
    icon: Eraser,
    look: 'destructive',
    typeToConfirm: 'DELETE',
    question: 'Delete this campaign permanently?',
    description:
      'The campaign will be erased from the database. This cannot be undone.',
    done: 'Campaign permanently deleted.',
    run: (campaign) => permanentlyDeleteCampaign(campaign._id),
  },
};

const ACTIONS_BY_STATUS = {
  pending: ['approve', 'reject', 'delete'],
  active: ['flag', 'close', 'delete'],
  flagged: ['reinstate', 'reject', 'delete'],
  rejected: ['delete'],
  closed: ['delete'],
};

// Refused when the creator's account is deactivated or deleted, and to the creator
const GOES_LIVE = ['approve', 'reinstate'];

export const isOwn = (campaign, user) =>
  Boolean(user) && campaign.creator?._id === user._id;

/** Names of the actions this user can take on this campaign. */
export function getValidActions(campaign, user) {
  if (campaign.isDeleted) {
    return user?.role === 'admin' ? ['restore', 'purge'] : ['restore'];
  }
  const actions = ACTIONS_BY_STATUS[campaign.status] ?? [];
  return campaign.creator?.isDeleted || isOwn(campaign, user)
    ? actions.filter((name) => !GOES_LIVE.includes(name))
    : actions;
}

/**
 * Which of these actions are buttons, and which are in the menu. A menu for the
 * only one would just be another click.
 */
export function splitActions(names) {
  const isInMenu = (name) => names.length > 1 && Boolean(ACTIONS[name].icon);
  return {
    buttons: names.filter((name) => !isInMenu(name)),
    menu: names.filter(isInMenu),
  };
}
