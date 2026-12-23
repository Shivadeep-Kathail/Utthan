const jwt = require('jsonwebtoken');
const AppError = require('../utils/appError');
const User = require('../models/userModel');

const getToken = (req) => {
  if (req.headers.authorization?.startsWith('Bearer')) {
    return req.headers.authorization.split(' ')[1];
  }
  return req.cookies.jwt;
};

/** Read the login token, or throw a 401 when it is expired or not ours. */
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET_KEY);
  } catch {
    throw new AppError('Your session has ended. Please log in again.', 401);
  }
};

/** Find the logged-in user, or throw a 401 explaining why there isn't one. */
const authenticate = async (req) => {
  const token = getToken(req);
  if (!token) {
    throw new AppError('You are not logged in! Please login to continue.', 401);
  }

  const decoded = verifyToken(token);
  const currentUser = await User.findById(decoded.id).select(
    '+passwordChangedAt',
  );

  if (!currentUser || currentUser.isDeleted) {
    throw new AppError(
      'The user belonging to this token no longer exists.',
      401,
    );
  }

  if (currentUser.changedPasswordAfter(decoded.iat)) {
    throw new AppError('Password recently changed! Please login again.', 401);
  }

  return currentUser;
};

exports.protect = async (req, res, next) => {
  req.user = await authenticate(req);
  next();
};

/**
 * For public routes that show more to some users. Sets req.user when there is
 * a valid login, and otherwise treats the request as logged out.
 */
exports.optionalAuth = async (req, res, next) => {
  try {
    req.user = await authenticate(req);
  } catch (err) {
    if (err.statusCode !== 401) throw err;
  }
  next();
};

exports.requireRole = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', 403),
      );
    }
    next();
  };
};
