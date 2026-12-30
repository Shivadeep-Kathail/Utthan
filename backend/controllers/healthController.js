const mongoose = require('mongoose');
const AppError = require('../utils/appError');
const { listAddresses } = require('../utils/visitorAddress');

/**
 * Is the server running? The hosting service asks this every few seconds, and
 * restarts the server when there is no good answer.
 *
 * So it stays a 200 when the database can't be reached. Restarting doesn't
 * bring that back, and would also take away the pages that say what is wrong.
 * Only a server that is stopping says so, with a 503.
 */
exports.getHealth = (req, res) => {
  const isConnected =
    mongoose.connection.readyState === mongoose.ConnectionStates.connected;

  const { isStopping } = req.app.locals;

  res.set('Cache-Control', 'no-store');
  res.status(isStopping ? 503 : 200).json({
    status: isStopping ? 'error' : 'success',
    data: {
      database: isConnected ? 'connected' : 'disconnected',
    },
  });
};

/**
 * Only to find the right TRUST_PROXY on a new host, with SHOW_VISITOR_ADDRESS.
 * It tells people nothing but the addresses that their own request came
 * through. TRUST_PROXY is the position of their real one, counted from 0, and
 * `counted` then shows that one, whatever they put in front of it.
 */
exports.getAddress = (req, res, next) => {
  if (process.env.SHOW_VISITOR_ADDRESS !== 'true') {
    return next(
      new AppError(`Cannot find ${req.originalUrl} on this server!`, 404),
    );
  }
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'success',
    data: {
      addresses: listAddresses(req),
      counted: req.ip,
    },
  });
};
