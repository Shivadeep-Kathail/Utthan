/**
 * Every way a user gains or loses access, in one place.
 *
 *   changeRole  active user → another role
 *   deactivate  active user → deactivated, by an admin
 *   recover     deactivated → active
 *   eraseOwn    active user → erased, by themselves
 *   purge       deactivated → erased, by an admin
 *
 * "Deactivated" is stored as isDeleted, and "erased" also has erasedAt. Nothing
 * leads away from there: only an empty record is left, see personalData.js.
 * Changes that could remove an admin run one at a time (see changeAccess), so
 * there is always an active admin left.
 */
const mongoose = require('mongoose');
const User = require('../models/userModel');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const GoodsDonation = require('../models/GoodsDonationModel');
const Participation = require('../models/participationModel');
const AppError = require('../utils/appError');
const { isDemoAccount } = require('../utils/demoAccounts');
const { flagCampaignsOf } = require('./campaignLifecycle');
const live = require('./live');
const notifications = require('./notifications');
const { eraseAllOf } = require('./personalData');
const { releaseAllOf } = require('./promises');

const ACTIVE_ADMIN = { role: 'admin', ...User.ACTIVE };

/**
 * Run `work` in a transaction. Nothing is saved if it throws.
 *
 * Updating every active admin first makes two of these transactions conflict.
 * MongoDB then retries the second one, which sees the result of the first.
 * Without that, two admins demoting each other would both succeed.
 */
const changeAccess = async (work) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      await User.updateMany(
        ACTIVE_ADMIN,
        { $inc: { adminLock: 1 } },
        { session, timestamps: false },
      );
      return work(session);
    });
  } finally {
    await session.endSession();
  }
};

/** The acting admin may have lost their role since the request was let in. */
const requireStillAdmin = async (adminId, session) => {
  const isAdmin = await User.exists({ _id: adminId, ...ACTIVE_ADMIN }).session(
    session,
  );
  if (!isAdmin) {
    throw new AppError(
      'You do not have permission to perform this action',
      403,
    );
  }
};

const findUser = async (id, session = null) => {
  const user = await User.findById(id).session(session);
  if (!user) throw new AppError('User not found.', 404);
  return user;
};

const refuseSelf = (id, adminId, message) => {
  if (id === adminId) throw new AppError(message, 400);
};

const refuseErased = ({ erasedAt }) => {
  if (erasedAt) {
    throw new AppError(
      'This account was deleted, so nothing about it can be changed any more.',
      409,
    );
  }
};

/** Save only the given fields, so unrelated old data can't fail validation. */
const update = (user, changes, session) =>
  User.findByIdAndUpdate(user._id, changes, {
    returnDocument: 'after',
    session,
  });

/**
 * Hide the campaigns of a user and give back what they had promised to others.
 * Returns both, for announceClosed.
 */
const withdraw = async (user, byId, reason, session) => {
  const hidden = await flagCampaignsOf(user._id, byId, reason, session);
  const { pledges, places } = await releaseAllOf(user._id, session);
  return { hidden, pledges, places };
};

const deactivateInSession = async (user, byId, reason, session) => {
  const updated = await update(
    user,
    {
      $set: { isDeleted: true, deletedAt: new Date(), deletedBy: byId },
      $unset: { passwordResetToken: 1, passwordResetTokenExpiry: 1 },
    },
    session,
  );
  return { user: updated, ...(await withdraw(user, byId, reason, session)) };
};

const eraseInSession = async (user, byId, session) => {
  // Everybody who looks at the live site sees what they did
  if (isDemoAccount(user)) {
    throw new AppError("Demo accounts can't be deleted.", 409);
  }
  const reason = "The creator's account was deleted.";
  const withdrawn = await withdraw(user, byId, reason, session);
  return { user: await eraseAllOf(user, session), ...withdrawn };
};

/** Tell everyone it concerns, after the account was closed. */
const announceClosed = async ({ user, pledges, places }) => {
  live.endAllSessions(user.id);
  [...pledges, ...places].forEach(({ campaign }) =>
    live.campaignChanged(campaign),
  );
  await notifications.pledgesLost(pledges);
};

exports.changeRole = (id, adminId, role) => {
  if (!User.ROLES.includes(role)) {
    throw new AppError(`Role must be one of: ${User.ROLES.join(', ')}.`, 400);
  }
  refuseSelf(id, adminId, 'You cannot change your own role.');

  return changeAccess(async (session) => {
    await requireStillAdmin(adminId, session);
    const user = await findUser(id, session);
    refuseErased(user);
    if (user.isDeleted) {
      throw new AppError('Recover the user before changing their role.', 409);
    }
    if (user.role === role) {
      throw new AppError(`User is already a ${role}.`, 409);
    }
    return update(user, { role }, session);
  });
};

exports.deactivate = async (id, adminId) => {
  refuseSelf(id, adminId, 'You cannot deactivate your own account here.');

  const reason = "The creator's account was deactivated.";
  const closed = await changeAccess(async (session) => {
    await requireStillAdmin(adminId, session);
    const user = await findUser(id, session);
    refuseErased(user);
    if (user.isDeleted) {
      throw new AppError('This user is already deactivated.', 409);
    }
    if (user.role === 'admin') {
      throw new AppError(
        'Admins cannot be deactivated. Change their role first.',
        409,
      );
    }
    return deactivateInSession(user, adminId, reason, session);
  });

  await announceClosed(closed);
  // The user reads these if an admin recovers the account
  await notifications.campaignsFlagged(closed.hidden, reason);
  return closed.user;
};

/** A user deletes their own account. Admins can only leave if another stays. */
exports.eraseOwn = async (id) => {
  const closed = await changeAccess(async (session) => {
    const user = await findUser(id, session);
    if (user.isDeleted) throw new AppError('User not found.', 404);
    const result = await eraseInSession(user, user._id, session);

    if (
      user.role === 'admin' &&
      !(await User.exists(ACTIVE_ADMIN).session(session))
    ) {
      throw new AppError(
        'You are the only admin. Make someone else an admin first.',
        409,
      );
    }
    return result;
  });

  await announceClosed(closed);
};

/**
 * Their campaigns stay flagged until a moderator reinstates them. What they
 * had promised is not promised again, because others may have it by now.
 */
exports.recover = async (id) => {
  const user = await findUser(id);
  refuseErased(user);
  const recovered = await User.findOneAndUpdate(
    { _id: user._id, isDeleted: true, ...User.NOT_ERASED },
    { $set: { isDeleted: false }, $unset: { deletedAt: 1, deletedBy: 1 } },
    { returnDocument: 'after' },
  );
  if (!recovered) {
    throw new AppError('Only deactivated users can be recovered.', 409);
  }
  return recovered;
};

/** How many records point to this user. */
exports.countActivity = async (id) => {
  const [campaigns, donations, pledges, participations] = await Promise.all([
    Campaign.countDocuments({ creator: id }),
    Donation.countDocuments({ donor: id }),
    GoodsDonation.countDocuments({ donor: id }),
    Participation.countDocuments({ participant: id }),
  ]);
  return { campaigns, donations, pledges, participations };
};

/** An admin deletes a deactivated account, whose owner can't log in any more. */
exports.purge = async (id, adminId) => {
  refuseSelf(id, adminId, 'You cannot permanently delete your own account.');

  const closed = await changeAccess(async (session) => {
    await requireStillAdmin(adminId, session);
    const user = await findUser(id, session);
    refuseErased(user);
    if (!user.isDeleted) {
      throw new AppError(
        'Only deactivated users can be permanently deleted.',
        409,
      );
    }
    if (user.role === 'admin') {
      throw new AppError('Admin accounts cannot be permanently deleted.', 409);
    }
    return eraseInSession(user, adminId, session);
  });

  await announceClosed(closed);
};
