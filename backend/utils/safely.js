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
      // Only the stack: the error itself can contain names and texts
      console.error(`${label}:`, err.stack);
    }
  };
