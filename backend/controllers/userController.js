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
  await user.save();

  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });
};

exports.deleteMe = async (req, res) => {
  await lifecycle.closeOwn(req.user.id);
  res.clearCookie('jwt', getCookieOptions());
  res.status(204).end();
};
