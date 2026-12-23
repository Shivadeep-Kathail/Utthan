const stats = require('../services/stats');

const send = (count) => async (req, res) => {
  res.status(200).json({
    status: 'success',
    data: {
      stats: await count(),
    },
  });
};

exports.getPublicStats = send(stats.getPublicStats);
exports.getAdminStats = send(stats.countAdminStats);
