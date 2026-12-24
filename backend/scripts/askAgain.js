/**
 * For the scripts that check the AI: they ask many questions at once, and
 * Google sometimes says that this was too fast or that it is overloaded.
 */
const ATTEMPTS = 4;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Run `ask`, again after a pause if Google had no time for it. */
const askAgain = async (ask, pause, attempts = ATTEMPTS) => {
  try {
    return await ask();
  } catch (err) {
    if (attempts === 1 || !/refused with (429|503)/.test(err.message))
      throw err;
    await wait(pause);
    return askAgain(ask, pause, attempts - 1);
  }
};

module.exports = askAgain;
