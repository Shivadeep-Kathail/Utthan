/**
 * When the current day, week and month started in India, wherever the server
 * runs. India is always 5½ hours ahead of UTC and never changes its clocks.
 */
const OFFSET = 5.5 * 60 * 60 * 1000;

/** The date in India, as [year, month, day, days since Monday]. */
const readDate = (moment) => {
  const date = new Date(moment.getTime() + OFFSET);
  return [
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    (date.getUTCDay() + 6) % 7,
  ];
};

const midnight = (year, month, day) =>
  new Date(Date.UTC(year, month, day) - OFFSET);

/** Today, 00:00 */
exports.startOfDay = (moment) => {
  const [year, month, day] = readDate(moment);
  return midnight(year, month, day);
};

/** Monday, 00:00 */
exports.startOfWeek = (moment) => {
  const [year, month, day, sinceMonday] = readDate(moment);
  return midnight(year, month, day - sinceMonday);
};

/** The first day of the month, 00:00 */
exports.startOfMonth = (moment) => {
  const [year, month] = readDate(moment);
  return midnight(year, month, 1);
};

/** So many days after this moment, at a time such as '09:30' in India. */
exports.atTime = (moment, days, time) => {
  const [year, month, day] = readDate(moment);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(
    midnight(year, month, day + days).getTime() +
      (hours * 60 + minutes) * 60 * 1000,
  );
};
