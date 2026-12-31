const addressSearch = require('../services/addressSearch');
const AppError = require('../utils/appError');
const log = require('../utils/log');
const { ADDRESS } = require('../utils/maxLength');

const MIN_TEXT = 3;

/**
 * Find places by their name. The text comes in the body and not in the address,
 * so that no server on the way writes it down.
 */
exports.searchPlaces = async (req, res) => {
  const { text } = req.body ?? {};
  const length = typeof text === 'string' ? text.trim().length : 0;
  if (length < MIN_TEXT || length > ADDRESS) {
    throw new AppError(
      `Please search with ${MIN_TEXT} to ${ADDRESS} characters.`,
      400,
    );
  }

  let places;
  try {
    places = await addressSearch.search(text);
  } catch (err) {
    // During a pause, the reason for it is in the log already
    if (!err.isPaused) log.error(err.message);
    throw new AppError('The address search is not available right now.', 503);
  }

  res.status(200).json({
    status: 'success',
    results: places.length,
    data: {
      places,
    },
  });
};
