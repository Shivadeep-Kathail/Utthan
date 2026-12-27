/**
 * How far a creator can move a campaign.
 *
 * People trust a campaign because a moderator approved it for one place. That
 * place is kept in `originalLocation`, and the creator has to stay near it. It
 * is always measured from there, so many small moves don't add up to a big one.
 *
 * Before the first approval there is no originalLocation and no limit.
 */
const AppError = require('../utils/appError');

/** The website gets it from here too, with describeLimit. */
const MAX_MOVE_KM = 10;

// The same as on the website's map (Leaflet), so both agree at the edge
const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees) => (degrees * Math.PI) / 180;
const halfChord = (from, to) => Math.sin(toRadians(to - from) / 2) ** 2;

/** The kilometres between two places, each as [longitude, latitude]. */
const getDistance = ([lngA, latA], [lngB, latB]) => {
  const chord =
    halfChord(latA, latB) +
    Math.cos(toRadians(latA)) *
      Math.cos(toRadians(latB)) *
      halfChord(lngA, lngB);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(chord)));
};

/**
 * Call this after a new location was set on the campaign, and before it is
 * saved. `before` is where it was. A creator is refused when it is too far
 * away. The choice of an admin becomes the original place.
 */
exports.checkMove = async (campaign, before, isCreator) => {
  if (!campaign.originalLocation) return;
  // One that isn't a place at all is refused like everywhere else
  await campaign.validate('location.coordinates');

  const { coordinates } = campaign.location;
  if (!isCreator) {
    // Not when only the address was corrected
    const isMoved = coordinates.some((value, i) => value !== before[i]);
    if (isMoved) campaign.originalLocation = [...coordinates];
    return;
  }
  if (getDistance(campaign.originalLocation, coordinates) > MAX_MOVE_KM) {
    throw new AppError(
      `Choose a place within ${MAX_MOVE_KM} km of the original location.`,
      422,
    );
  }
};

/** What the edit page has to know. Only for its creator and admins. */
exports.describeLimit = ({ originalLocation }) =>
  originalLocation ? { originalLocation, maxMoveKm: MAX_MOVE_KM } : {};
