const log = require('./log');

/**
 * Make a function that logs its errors instead of throwing them, for work that
 * follows a payment or a decision and must never make it look failed.
 */
module.exports =
  (label, work) =>
  async (...args) => {
    try {
      await work(...args);
    } catch (err) {
      log.error(label, err);
    }
  };
