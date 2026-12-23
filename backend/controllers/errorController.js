const AppError = require('./../utils/appError');

const handleCastErrorDB = (err) => {
  const message = `Invalid ${err.path}: ${err.value}.`;
  return new AppError(message, 400);
};

const handleDuplicateFieldsDB = (err) => {
  const value = Object.values(err.keyValue)[0];
  const message = `Duplicate field value: ${value}. Please use another value.`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = (err) => {
  const errors = Object.values(err.errors).map((el) => el.message);
  const message = `Invalid input data, ${errors.join('. ')}`;
  return new AppError(message, 400);
};

/** Turn known database errors into a clear message for the client. */
const translate = (err) => {
  if (err.name === 'CastError') return handleCastErrorDB(err);
  if (err.code === 11000) return handleDuplicateFieldsDB(err);
  if (err.name === 'ValidationError') return handleValidationErrorDB(err);
  return err;
};

const sendDevError = (err, stack, req, res) => {
  if (req.originalUrl.startsWith('/api')) {
    res.status(err.statusCode).json({
      status: err.status,
      error: err,
      message: err.message,
      stack,
    });
  } else {
    res.status(err.statusCode).render('error', {
      title: 'Something went wrong!',
      msg: err.message,
    });
  }
};

const sendProdError = (err, req, res) => {
  if (req.originalUrl.startsWith('/api')) {
    //operational error: trusted errors- send message to clients
    if (err.isOperational) {
      res.status(err.statusCode).json({
        status: err.status,
        message: err.message,
      });
    } else {
      //programming error or some unknown erros: do not leak error deatils to clients

      console.error('ERROR: ', err);

      res.status(500).json({
        status: 'error',
        message: 'Something went wrong!',
      });
    }
  } else {
    //operational error: trusted errors- send message to clients
    if (err.isOperational) {
      res.status(err.statusCode).render('error', {
        title: 'Something went wrong!',
        msg: err.message,
      });
    } else {
      //programming error or some unknown erros: do not leak error deatils to clients

      console.error('ERROR: ', err);

      res.status(500).render('error', {
        title: 'Something went wrong!',
        msg: 'Please try again later.',
      });
    }
  }
};

module.exports = (err, req, res, next) => {
  const error = translate(err);
  error.statusCode = error.statusCode || 500;
  error.status = error.status || 'error';

  // The status and message are the same everywhere. Development also gets the
  // details, with the stack of the original error.
  if (process.env.NODE_ENV === 'development') {
    sendDevError(error, err.stack, req, res);
  } else {
    sendProdError(error, req, res);
  }
};
