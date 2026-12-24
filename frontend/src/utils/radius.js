/** How far around a place can be searched. The server allows 1 to 200 km. */

export const DEFAULT_RADIUS = '25';

export const RADIUS_OPTIONS = ['5', '10', '25', '50', '100', '200'].map((value) => ({
  value,
  label: `Within ${value} km`,
}));

export const LARGEST_RADIUS = RADIUS_OPTIONS.at(-1).value;
