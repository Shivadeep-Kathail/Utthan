const AppError = require('../utils/appError');
const FRONTEND_URL = require('../config/frontendUrl');
const User = require('../models/userModel');
const googleLogin = require('../services/googleLogin');
const live = require('../services/live');
const { sendEmail } = require('../utils/email');
const safely = require('../utils/safely');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const isText = (value) => typeof value === 'string' && value !== '';

// iat keeps its milliseconds, so a password change can tell the sessions from
// just before it apart from the new one.
const signToken = (id) =>
  jwt.sign({ id, iat: Date.now() / 1000 }, process.env.JWT_SECRET_KEY, {
    expiresIn: process.env.JWT_EXPIRY,
  });

/** Log the user in. The token only travels in the cookie, never in the body. */
const sendToken = (user, statusCode, res) => {
  const token = signToken(user._id);

  const cookieOptions = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRY * 24 * 60 * 60 * 1000,
    ),
    httpOnly: true,
  };

  if (process.env.NODE_ENV === 'production') cookieOptions.secure = true;
  res.cookie('jwt', token, cookieOptions);

  res.status(statusCode).json({
    status: 'success',
    data: {
      user,
    },
  });
};

exports.signup = async (req, res, next) => {
  const { name, email, password, passwordConfirm } = req.body ?? {};
  const newUser = await User.create({ name, email, password, passwordConfirm });

  sendToken(newUser, 201, res);
};

exports.login = async (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (!isText(email) || !isText(password)) {
    return next(new AppError('Please provide email and password', 400));
  }

  // A deactivated account gets the same answer as a wrong password
  const user = await User.findOne({ email, ...User.ACTIVE }).select(
    '+password',
  );
  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new AppError('Incorrect email or password', 401));
  }

  sendToken(user, 200, res);
};

/** What the button needs. Without a client ID, the website hides it. */
exports.getGoogle = (req, res) => {
  res.status(200).json({
    status: 'success',
    data: {
      clientId: googleLogin.getClientId(),
    },
  });
};

exports.loginWithGoogle = async (req, res) => {
  const { credential, password } = req.body ?? {};
  const person = await googleLogin.readPerson(credential);
  const { user, isNew } = await googleLogin.logIn(person, password);

  sendToken(user, isNew ? 201 : 200, res);
};

exports.logout = (req, res) => {
  live.endSession(req.cookies.jwt);
  res.clearCookie('jwt', {
    httpOnly: true,
  });
  res.status(200).json({
    status: 'success',
    message: 'Logged out successfully',
  });
};

exports.updatePassword = async (req, res, next) => {
  const { passwordCurrent, password, passwordConfirm } = req.body ?? {};
  if (!isText(passwordCurrent) || !isText(password)) {
    return next(
      new AppError('Please provide your current and new password.', 400),
    );
  }

  const user = await User.findById(req.user.id).select('+password');
  if (!user) {
    return next(new AppError('User not found', 404));
  }

  // 403, because 401 means the session has ended
  if (!(await user.correctPassword(passwordCurrent, user.password))) {
    return next(new AppError('Your current password is incorrect.', 403));
  }

  user.password = password;
  user.passwordConfirm = passwordConfirm;
  await user.save();
  live.endAllSessions(user.id);

  sendToken(user, 200, res);
};

/** The link works once, for 10 minutes. */
const sendResetLink = safely('Password reset email', async (user) => {
  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });

  const message = [
    `Hello ${user.name},`,
    'Open this link to choose a new Utthan password. It works once and expires in 10 minutes.',
    `${FRONTEND_URL}/reset-password/${resetToken}`,
    "If you didn't ask for this, ignore this email. Nothing changes then.",
  ].join('\n\n');

  await sendEmail({
    email: user.email,
    subject: 'Reset your Utthan password',
    message,
  });
});

exports.forgotPassword = async (req, res, next) => {
  const email = req.body?.email;
  if (!isText(email)) {
    return next(new AppError('Please provide your email address.', 400));
  }

  const user = await User.findOne({ email, ...User.ACTIVE });

  // The answer must not show whether there is an account. So it is the same,
  // and just as fast: the email is sent afterwards, and errors are only logged.
  res.status(200).json({
    status: 'success',
    message:
      'If an account exists with the provided email, a password reset link has been sent.',
  });
  if (user) await sendResetLink(user);
};

exports.resetPassword = async (req, res, next) => {
  const { password, passwordConfirm } = req.body ?? {};
  if (!isText(password)) {
    return next(new AppError('Please provide a new password.', 400));
  }

  const hashedToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetTokenExpiry: { $gt: Date.now() },
    ...User.ACTIVE,
  }).select(
    '+passwordResetToken +passwordResetTokenExpiry +googleId +isGoogleMailbox',
  );

  const invalidLink = () =>
    new AppError('This reset link is invalid or has expired.', 400);
  if (!user) return next(invalidLink());

  user.password = password;
  user.passwordConfirm = passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetTokenExpiry = undefined;
  // The email shows who has this address today. An address outside of Google can
  // have had another owner, whose Google account must not open this one.
  if (!user.isGoogleMailbox) {
    user.googleId = undefined;
    user.isGoogleMailbox = undefined;
  }

  // Save only if the link is still unused, in case it was opened twice
  user.$where = { passwordResetToken: hashedToken, ...User.ACTIVE };
  try {
    await user.save();
  } catch (err) {
    if (err.name !== 'DocumentNotFoundError') throw err;
    return next(invalidLink());
  }
  live.endAllSessions(user.id);

  sendToken(user, 200, res);
};
