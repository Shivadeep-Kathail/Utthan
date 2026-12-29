/**
 * When the event of a campaign takes place, and how long people can join it.
 * Everything on the server that depends on this asks here. The website follows
 * the same rules, see frontend/src/utils/eventTime.js.
 *
 * An event that starts and ends on the same day can be joined until it starts,
 * and a longer one until it ends. The days are days in India. Campaigns that
 * are older than this have no date, and can always be joined.
 */
const AppError = require('./appError');
const { startOfDay } = require('./indiaTime');

const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 180;

exports.FIELDS = ['eventStart', 'eventEnd'];

const hasPassed = (moment, now) => moment != null && moment <= now;

const hasStarted = ({ eventStart }, now = new Date()) =>
  hasPassed(eventStart, now);
exports.hasStarted = hasStarted;

const hasEnded = ({ eventEnd }, now = new Date()) => hasPassed(eventEnd, now);
exports.hasEnded = hasEnded;

const isOnOneDay = ({ eventStart, eventEnd }) =>
  startOfDay(eventStart).getTime() === startOfDay(eventEnd).getTime();

/** Is joining still open, as far as the time of the event is concerned? */
exports.canJoinAt = (campaign, now = new Date()) =>
  !hasEnded(campaign, now) &&
  !(hasStarted(campaign, now) && isOnOneDay(campaign));

/** Why nobody can join any more. */
exports.describeClosed = (campaign, now = new Date()) =>
  hasEnded(campaign, now)
    ? 'This event has ended.'
    : 'The event has started, so joining is closed.';

/** What is wrong with the dates of an event, as [field, message], or null. */
exports.findProblem = ({ eventStart, eventEnd }, now = new Date()) => {
  if (!eventStart || !eventEnd) {
    return [
      eventStart ? 'eventEnd' : 'eventStart',
      'Please say when the event starts and when it ends.',
    ];
  }
  if (hasPassed(eventStart, now)) {
    return ['eventStart', 'The event must start in the future.'];
  }
  const inOneYear = new Date(now);
  inOneYear.setUTCFullYear(inOneYear.getUTCFullYear() + 1);
  if (eventStart > inOneYear) {
    return ['eventStart', 'The event can start at most 1 year from now.'];
  }
  if (eventEnd <= eventStart) {
    return ['eventEnd', 'The event must end after it starts.'];
  }
  if (eventEnd - eventStart > MAX_DAYS * DAY) {
    return ['eventEnd', `The event can last at most ${MAX_DAYS} days.`];
  }
  return null;
};

const WITH_ZONE =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * The moment in a request, such as 2027-01-09T09:00:00+05:30. Without its time
 * zone it would mean another moment on every server, so it is refused then.
 */
exports.readMoment = (value) => {
  const [, year, month, day] =
    (typeof value === 'string' && value.match(WITH_ZONE)) || [];
  const moment = new Date(year ? value : NaN);
  // JavaScript turns 31 February into a day in March
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (Number.isNaN(moment.getTime()) || Number(day) > daysInMonth) {
    throw new AppError(
      'The start and end of an event must be a date and time with a time zone, such as 2027-01-09T09:00:00+05:30.',
      400,
    );
  }
  return moment;
};

const write = (options) => {
  const { format } = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    ...options,
  });
  return format;
};
const writeDay = write({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const writeTime = write({ hour: 'numeric', minute: '2-digit', hour12: true });

/** Sat, 9 Jan 2027, 9:00 am to 1:00 pm. In Indian time, like on the website. */
exports.describe = (event) => {
  const [start, end] = [event.eventStart, event.eventEnd];
  const until = isOnOneDay(event)
    ? writeTime(end)
    : `${writeDay(end)}, ${writeTime(end)}`;
  return `${writeDay(start)}, ${writeTime(start)} to ${until}`;
};
