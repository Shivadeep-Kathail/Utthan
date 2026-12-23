/**
 * Remember what an async function returned for `duration` milliseconds.
 *
 * Calls at the same moment share one result, so many visitors at once cause
 * only one count. An error is passed on but not remembered: the next call
 * tries again.
 */
module.exports = (load, duration) => {
  let result = null;
  let expiresAt = 0;

  return () => {
    if (result && Date.now() < expiresAt) return result;

    const current = load();
    result = current;
    expiresAt = Date.now() + duration;
    current.catch(() => {
      if (result === current) result = null;
    });
    return current;
  };
};
