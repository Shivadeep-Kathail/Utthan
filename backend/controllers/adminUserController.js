const User = require('../models/userModel');
const AppError = require('../utils/appError');
const ApiFeatures = require('../utils/apiFeatures');
const lifecycle = require('../services/userLifecycle');

const LIST_OPTIONS = {
  filter: ['role', 'email'],
  range: ['createdAt'],
  sort: ['createdAt', 'name', 'email', 'role'],
  fields: [
    'name',
    'email',
    'role',
    'phone',
    'image',
    'isDeleted',
    'deletedAt',
    'erasedAt',
    'createdAt',
  ],
};

const STATES = {
  active: User.ACTIVE,
  // Those that can be recovered
  deactivated: { isDeleted: true, ...User.NOT_ERASED },
  deleted: { erasedAt: { $ne: null } },
};

/** ?state=active|deactivated|deleted and ?search= (part of a name or email). */
const readListFilters = ({ state, search }) => {
  const hasState = typeof state === 'string' && Object.hasOwn(STATES, state);
  const filters = hasState ? { ...STATES[state] } : {};

  const text = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (text) {
    // Escaped, so what was typed is matched as plain text
    const pattern = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const contains = { $regex: pattern, $options: 'i' };
    filters.$or = [{ name: contains }, { email: contains }];
  }
  return filters;
};

const sendUsers = async (query, req, res) => {
  const { rows, paging } = await new ApiFeatures(
    User.find(query),
    req.query,
    LIST_OPTIONS,
  ).run();

  res.status(200).json({
    status: 'success',
    ...paging,
    data: {
      users: rows,
    },
  });
};

exports.getAllUsers = (req, res) =>
  sendUsers(readListFilters(req.query), req, res);

exports.getDeletedUsers = (req, res) =>
  sendUsers(readListFilters({ ...req.query, state: 'deactivated' }), req, res);

exports.getUser = async (req, res, next) => {
  const user = await User.findById(req.params.id).populate('deletedBy', 'name');
  if (!user) {
    return next(new AppError('User not found.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: {
      user,
      activity: await lifecycle.countActivity(user._id),
    },
  });
};

const sendUser = (res, user) =>
  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });

exports.changeUserRole = async (req, res) => {
  sendUser(
    res,
    await lifecycle.changeRole(req.params.id, req.user.id, req.body?.role),
  );
};

exports.deactivateUser = async (req, res) => {
  sendUser(res, await lifecycle.deactivate(req.params.id, req.user.id));
};

exports.recoverUser = async (req, res) => {
  sendUser(res, await lifecycle.recover(req.params.id));
};

exports.permanentlyDeleteUser = async (req, res) => {
  await lifecycle.purge(req.params.id, req.user.id);
  res.status(204).end();
};
