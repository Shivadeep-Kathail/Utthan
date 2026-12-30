const mongoose = require('mongoose');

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
