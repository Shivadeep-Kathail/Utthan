const AppError = require('../utils/appError');
const endSentence = require('../utils/endSentence');
const log = require('../utils/log');

const handleCastErrorDB = (err) => new AppError(`Invalid ${err.path}.`, 400);

const handleDuplicateFieldsDB = (err) => {
  const value = Object.values(err.keyValue ?? {})[0];
  const message = `Duplicate field value: ${value}. Please use another value.`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = (err) => {
  const errors = Object.values(err.errors).map((el) => endSentence(el.message));
  return new AppError(`Invalid input data, ${errors.join(' ')}`, 400);
};

// Express could not read the request. These are its names for the reasons.
const UNREADABLE = {
  'entity.parse.failed': 'The request is not valid JSON.',
  'entity.too.large': 'The request is too large.',
};
const handleUnreadableRequest = (err) =>
  new AppError(
    UNREADABLE[err.type] ?? 'The request could not be understood.',
    err.status,
  );

/** Turn known errors into a clear message for the client. */
const translate = (err) => {
  if (err.isOperational) return err;
  if (err.name === 'CastError') return handleCastErrorDB(err);
  if (err.code === 11000) return handleDuplicateFieldsDB(err);
  if (err.name === 'ValidationError') return handleValidationErrorDB(err);
  if (err.status >= 400 && err.status < 500) {
    return handleUnreadableRequest(err);
  }
  return err;
};

module.exports = (err, req, res, next) => {
  const error = translate(err);
  if (!error.isOperational) log.error('Unexpected error', err);

  // Half of the response is already sent. Express would cut it off too, but
  // also write the whole error into the log
  if (res.headersSent) {
    res.destroy();
    return;
  }

  // Errors nobody expected may contain internal details, so visitors only get
  // a general message. Development also gets the stack of the original error.
  const isDevelopment = process.env.NODE_ENV === 'development';
  const isSafeToShow = error.isOperational || isDevelopment;

  res.status(isSafeToShow ? (error.statusCode ?? 500) : 500).json({
    status: (isSafeToShow && error.status) || 'error',
    message: isSafeToShow ? error.message : 'Something went wrong!',
    ...(isDevelopment && { stack: err.stack }),
  });
};
