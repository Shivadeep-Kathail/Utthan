/**
 * Active campaigns around a place, the nearest first.
 *
 * The place is where a visitor is. It is only used to answer the request: it
 * is never saved or logged, and error messages don't repeat it.
 */
const Campaign = require('../models/campaignModel');
const AppError = require('../utils/appError');

const MIN_RADIUS = 1;
const MAX_RADIUS = 200;
exports.MAX_RADIUS = MAX_RADIUS;
const DEFAULT_RADIUS = 25;
const MAX_RESULTS = 100;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * A number from the address, where it is text, or from the body. Otherwise
 * NaN: Number('') would be 0, a real place.
 */
const readNumber = (value) =>
  isText(value) || typeof value === 'number' ? Number(value) : NaN;
const isBetween = (number, min, max) => number >= min && number <= max;

/** Check { lng, lat, radius }. The radius is in km and can be left out. */
exports.readPlace = (query) => {
  const lng = readNumber(query.lng);
  const lat = readNumber(query.lat);
  if (!isBetween(lng, -180, 180) || !isBetween(lat, -90, 90)) {
    throw new AppError(
      'Please give a valid location: lng from -180 to 180 and lat from -90 to 90.',
      400,
    );
  }

  const hasRadius = query.radius !== undefined && query.radius !== '';
  const radius = hasRadius ? readNumber(query.radius) : DEFAULT_RADIUS;
  if (!isBetween(radius, MIN_RADIUS, MAX_RADIUS)) {
    throw new AppError(
      `The radius must be between ${MIN_RADIUS} and ${MAX_RADIUS} km.`,
      400,
    );
  }
  return { lng, lat, radius };
};

/**
 * Find the campaigns within `radius` km, at most 100. `total` also counts the
 * ones that were left out.
 *
 * `fields` are the only ones that leave the database. An aggregation ignores
 * `select: false` in the model, so without them it would return bank details.
 */
exports.find = async ({ lng, lat, radius }, fields, match = {}) => {
  const [{ rows, count }] = await Campaign.aggregate([
    {
      $geoNear: {
        key: 'location',
        near: { type: 'Point', coordinates: [lng, lat] },
        spherical: true,
        maxDistance: radius * 1000,
        distanceField: 'distance',
        distanceMultiplier: 0.001, // metres to km
        query: { ...match, status: 'active', isDeleted: false },
      },
    },
    {
      $facet: {
        rows: [
          // Many campaigns can share a place. The newest of those comes first
          { $sort: { distance: 1, _id: -1 } },
          { $limit: MAX_RESULTS },
          {
            $project: Object.fromEntries(
              [...fields, 'distance'].map((field) => [field, 1]),
            ),
          },
        ],
        count: [{ $count: 'total' }],
      },
    },
  ]);

  const campaigns = rows.map((row) => Campaign.hydrate(row));
  await Campaign.populate(campaigns, { path: 'creator', select: 'name' });

  return {
    total: count[0]?.total ?? 0,
    results: campaigns.map((campaign, i) => ({
      campaign,
      distance: Math.round(rows[i].distance * 100) / 100,
    })),
  };
};
