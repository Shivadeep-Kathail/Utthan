/**
 * What the quantity of an item counts, so that 5 kg of rice and 5 packets of
 * rice are different. Campaigns from before units existed have none, and are
 * written like pieces. The server has the same list and the same wording, see
 * backend/utils/units.js.
 */
export const UNITS = ['pieces', 'kg', 'litres', 'packets', 'sets', 'pairs'];

const ONE = { litres: 'litre', packets: 'packet', sets: 'set', pairs: 'pair' };

const isPieces = (unit) => !unit || unit === 'pieces';

/** 4, 4 kg, 1 packet */
export function withUnit(quantity, unit) {
  if (isPieces(unit)) return String(quantity);
  return `${quantity} ${quantity === 1 ? (ONE[unit] ?? unit) : unit}`;
}

/** 4 Blankets, 4 kg of Rice */
export const withItem = (quantity, unit, item) =>
  `${withUnit(quantity, unit)} ${isPieces(unit) ? '' : 'of '}${item}`;

/** 4 × Blankets, 4 kg Rice */
export const describeItem = ({ item, quantity, unit }) =>
  `${withUnit(quantity, unit)} ${isPieces(unit) ? '× ' : ''}${item}`;

/**
 * The one unit all these items are counted in, or null when they are mixed:
 * 5 kg and 2 pairs can't be added up.
 */
export function getCommonUnit(items) {
  const units = new Set(items.map(({ unit }) => (isPieces(unit) ? 'pieces' : unit)));
  return units.size === 1 ? [...units][0] : null;
}

/** A total of these items: 12 kg when all are in kg, and otherwise 12 items. */
export function describeTotal(total, items) {
  const unit = getCommonUnit(items);
  if (isPieces(unit)) return `${total} ${total === 1 ? 'item' : 'items'}`;
  return withUnit(total, unit);
}
