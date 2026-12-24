/**
 * What the quantity of an item counts, so that 5 kg of rice and 5 packets of
 * rice are different. Campaigns from before units existed have none, and are
 * written like pieces. The website has the same list and the same wording, see
 * frontend/src/utils/units.js.
 */
const UNITS = ['pieces', 'kg', 'litres', 'packets', 'sets', 'pairs'];

const ONE = { litres: 'litre', packets: 'packet', sets: 'set', pairs: 'pair' };

const isPieces = (unit) => !unit || unit === 'pieces';

/** 4, 4 kg, 1 packet */
const withUnit = (quantity, unit) => {
  if (isPieces(unit)) return String(quantity);
  return `${quantity} ${quantity === 1 ? (ONE[unit] ?? unit) : unit}`;
};

/** 4 × Blankets, 4 kg Rice */
const describeItem = (name, quantity, unit) =>
  `${withUnit(quantity, unit)} ${isPieces(unit) ? '× ' : ''}${name}`;

module.exports = { UNITS, withUnit, describeItem };
