const jwt = require('jsonwebtoken');
const { promisify } = require('util');
const AppError = require('../utils/appError');
const User = require('../models/userModel');

const LOGIN_ERRORS = [
  'JsonWebTokenError',
  'TokenExpiredError',
  'NotBeforeError',
];

const getToken = (req) => {
  if (req.headers.authorization?.startsWith('Bearer')) {
    return req.headers.authorization.split(' ')[1];
  }
  return req.cookies.jwt;
};

/** Find the logged-in user, or throw a 401 explaining why there isn't one. */
const authenticate = async (req) => {
  const token = getToken(req);
  if (!token) {
    throw new AppError('You are not logged in! Please login to continue.', 401);
  }

  const decoded = await promisify(jwt.verify)(
    token,
    process.env.JWT_SECRET_KEY,
  );
  const currentUser = await User.findById(decoded.id);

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
    const isLoginProblem =
      err.statusCode === 401 || LOGIN_ERRORS.includes(err.name);
    if (!isLoginProblem) throw err;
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
