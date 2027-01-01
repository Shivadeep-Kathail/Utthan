const getCookieOptions = require('../config/loginCookie');
const AppError = require('../utils/appError');
const User = require('../models/userModel');
const lifecycle = require('../services/userLifecycle');
const filterObject = require('../utils/filterObj');

exports.getMe = async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    return next(new AppError('User not found!', 404));
  }
  if (user.isDeleted) {
    return next(new AppError('User is no longer in use.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });
};

exports.updateMe = async (req, res, next) => {
  if (req.body?.password || req.body?.passwordConfirm) {
    return next(
      new AppError(
        'This route is not for password updates. Please use /updatePassword',
        400,
      ),
    );
  }

  const filteredBody = filterObject(req.body, 'name', 'image', 'phone');
  if (Object.keys(filteredBody).length === 0) {
    return next(new AppError('No valid fields provided for update.', 422));
  }

  const user = await User.findById(req.user.id);
  if (!user || user.isDeleted) {
    return next(new AppError('User not found.', 404));
  }

  // An empty phone number removes it
  if (['', null].includes(filteredBody.phone)) filteredBody.phone = undefined;
  Object.assign(user, filteredBody);
  // Unless the account was closed since it was read
  user.$where = User.ACTIVE;
  try {
    await user.save();
  } catch (err) {
    if (err.name !== 'DocumentNotFoundError') throw err;
    return next(new AppError('User not found.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });
};

/**
 * Is this really the owner of the account, and not somebody who found their
 * computer? 403 when it is wrong, because 401 means the session has ended.
 */
const requireOwner = async (user, { password, email }) => {
  const read = (value, name) => {
    if (typeof value === 'string' && value !== '') return value;
    throw new AppError(`Please enter your ${name}.`, 400);
  };

  if (user.password) {
    const typed = read(password, 'password');
    if (!(await user.correctPassword(typed, user.password))) {
      throw new AppError('This password is incorrect.', 403);
    }
    return;
  }
  // They only use Google, so there is no password to ask for
  const typed = read(email, 'email address');
  if (typed.trim().toLowerCase() !== user.email) {
    throw new AppError('This is not the email address of your account.', 403);
  }
};

/** Erases the account for good, so this asks who it is first. */
exports.deleteMe = async (req, res, next) => {
  const user = await User.findById(req.user.id).select('+password');
  if (!user) return next(new AppError('User not found.', 404));
  await requireOwner(user, req.body ?? {});

  await lifecycle.eraseOwn(user.id);
  res.clearCookie('jwt', getCookieOptions());
  res.status(204).end();
};
