/**
 * When the event of a campaign takes place, and how long people can join it.
 * Everything on the website that depends on this asks here. The server has the
 * same rules, see backend/utils/eventTime.js.
 *
 * An event that starts and ends on the same day can be joined until it starts,
 * and a longer one until it ends. Campaigns that are older than this have no
 * date, and can always be joined.
 *
 * All days and times are those in India, wherever the visitor is.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const OFFSET = '+05:30'; // all year, there is no summer time
const MAX_DAYS = 180;

/** What a date field and a time field need: ['2027-01-09', '09:00'] */
const toFields = (moment) =>
  new Date(new Date(moment).getTime() + 5.5 * HOUR).toISOString().slice(0, 16).split('T');

const hasPassed = (moment, now) => moment != null && new Date(moment) <= now;

export const hasStarted = ({ eventStart }, now = new Date()) => hasPassed(eventStart, now);
export const hasEnded = ({ eventEnd }, now = new Date()) => hasPassed(eventEnd, now);

const isOnOneDay = ({ eventStart, eventEnd }) =>
  toFields(eventStart)[0] === toFields(eventEnd)[0];

/** Is joining still open, as far as the time of the event is concerned? */
export const canJoinAt = (campaign, now = new Date()) =>
  !hasEnded(campaign, now) && !(hasStarted(campaign, now) && isOnOneDay(campaign));

/** Why nobody can join any more. */
export const describeClosed = (campaign) =>
  (hasEnded(campaign) ? 'This event has ended' : 'The event has started, so joining is closed');

/**
 * Can the date be changed? Not once the event has started. Only when it has
 * passed before the campaign was approved and nobody has joined, it can.
 */
export const canChangeEvent = (campaign) =>
  !hasStarted(campaign) ||
  (['pending', 'rejected'].includes(campaign.status) && !campaign.participantCount);

const write = (options) => {
  const { format } = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', ...options });
  return (moment) => format(new Date(moment));
};
const writeDay = write({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const writeTime = write({ hour: 'numeric', minute: '2-digit', hour12: true });
const writeDate = write({ day: 'numeric', month: 'short', year: 'numeric' });

/** Is it another time where this visitor is? Then the page says which one it means. */
export const isElsewhere = () => new Date().getTimezoneOffset() !== -5.5 * 60;
const nameZone = () => (isElsewhere() ? ' (Indian time)' : '');

/** Sat, 9 Jan 2027, 9:00 am to 1:00 pm */
export function describeEvent({ eventStart, eventEnd }) {
  if (!eventStart || !eventEnd) return 'Date to be announced';
  const isShort = isOnOneDay({ eventStart, eventEnd });
  const until = isShort ? writeTime(eventEnd) : `${writeDay(eventEnd)}, ${writeTime(eventEnd)}`;
  return `${writeDay(eventStart)}, ${writeTime(eventStart)} to ${until}`;
}

/** The same for visitors, who may be anywhere: Sat, 9 Jan 2027, 9:00 am to 1:00 pm (Indian time) */
export const describeEventHere = (campaign) =>
  describeEvent(campaign) + (campaign.eventStart ? nameZone() : '');

/** 9 Jan to 8 Mar 2027, or nothing for an event on one day. */
export function describeDays({ eventStart, eventEnd }) {
  if (isOnOneDay({ eventStart, eventEnd })) return '';
  const [first, last] = [writeDate(eventStart), writeDate(eventEnd)];
  const [year, lastYear] = [first, last].map((date) => date.slice(-5)); // ' 2027'
  return `${year === lastYear ? first.slice(0, -5) : first} to ${last}`;
}

/**
 * The same on a card, where there is less room: Sat, 9 Jan 2027, 9:00 am, or
 * 9 Jan to 8 Mar 2027. After the end it only says that.
 */
export function describeOnCard(campaign) {
  const { eventStart, eventEnd } = campaign;
  if (!eventStart || !eventEnd) return describeEvent(campaign);
  if (hasEnded(campaign)) return describeClosed(campaign);
  if (isOnOneDay(campaign)) {
    return `${writeDay(eventStart)}, ${writeTime(eventStart)}${nameZone()}`;
  }
  return describeDays(campaign);
}

/** 30 Dec 2026, the day it was in India */
export const describeDay = writeDate;

/** 30 December 2026, the day it was in India */
export const describeLongDay = write({ day: 'numeric', month: 'long', year: 'numeric' });

/** 30 Dec 2026, 5:30 pm, and for visitors elsewhere that this is Indian time */
export const describeMoment = (moment) =>
  `${writeDate(moment)}, ${writeTime(moment)}${nameZone()}`;

// ── The event pass ────────────────────────────────────────────

const writeMonth = write({ month: 'short' });
const writeNumber = write({ day: 'numeric' });
const writeWeekday = write({ weekday: 'short' });

/** The first day: { month: 'Jan', day: '9', weekday: 'Sat', date: 'Sat, 9 Jan 2027' } */
export const getFirstDay = ({ eventStart }) => ({
  month: writeMonth(eventStart),
  day: writeNumber(eventStart),
  weekday: writeWeekday(eventStart),
  date: writeDay(eventStart),
});

/**
 * 9:00 am to 1:00 pm. For several days it says which day each time is on,
 * because it may go on through the night.
 */
export function describeHours({ eventStart, eventEnd }) {
  const [from, to] = [writeTime(eventStart), writeTime(eventEnd)];
  const hours = isOnOneDay({ eventStart, eventEnd })
    ? `${from} to ${to}`
    : `First day from ${from}, last day until ${to}`;
  return hours + nameZone();
}

/**
 * Do people who joined have an event pass now? The server has the last word.
 * It leaves out the date of a campaign that is hidden from them.
 */
export const hasPass = ({ status, eventStart, eventEnd }) =>
  ['active', 'pending'].includes(status) && Boolean(eventStart && eventEnd);

/** For the question before leaving. `wayBack` says whether they can join again. */
export const describeLeaving = (campaign, wayBack) =>
  (hasPass(campaign) ? `${wayBack} Your event pass won't be valid any more.` : wayBack);

// ── In a form ──────────────────────────────────────────────────

/** An event as its fields have it. `lastDay` only counts when it `isLonger`. */
export const EMPTY_EVENT = { isLonger: false, day: '', lastDay: '', from: '', to: '' };

/** The fields of an event that is saved. */
export function toEventFields({ eventStart, eventEnd }) {
  if (!eventStart || !eventEnd) return EMPTY_EVENT;
  const [[day, from], [lastDay, to]] = [toFields(eventStart), toFields(eventEnd)];
  const isLonger = day !== lastDay;
  return { isLonger, day, lastDay: isLonger ? lastDay : '', from, to };
}

/** What the fields say, as it is sent: { eventStart: '2027-01-09T09:00:00+05:30', … } */
export const fromEventFields = ({ isLonger, day, lastDay, from, to }) => ({
  eventStart: `${day}T${from}:00${OFFSET}`,
  eventEnd: `${isLonger ? lastDay : day}T${to}:00${OFFSET}`,
});

/** Do both say the same? */
export const isSameEvent = (one, other) =>
  Object.entries(fromEventFields(one)).every(
    ([name, moment]) => moment === fromEventFields(other)[name],
  );

/** 2027-01-09 and 2 → 2027-01-11 */
const addDays = (day, count) =>
  new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);

function getInOneYear(now) {
  const inOneYear = new Date(now);
  inOneYear.setUTCFullYear(inOneYear.getUTCFullYear() + 1);
  return inOneYear;
}

/** The days that the calendar for the first and for the last day offers. */
export function getEventDays(day) {
  const now = new Date();
  const first = { min: toFields(now)[0], max: toFields(getInOneYear(now))[0] };
  const last = day
    ? { min: addDays(day, 1), max: addDays(day, MAX_DAYS) }
    : { min: addDays(first.min, 1), max: addDays(first.max, MAX_DAYS) };
  return { first, last };
}

/** What is wrong with the fields: { day: 'Please select a date' }. Empty when all is right. */
export function findEventProblems(fields) {
  const { isLonger, day, lastDay, from, to } = fields;
  const missing = {
    ...(!day && { day: isLonger ? 'Please select the first day' : 'Please select a date' }),
    ...(isLonger && !lastDay && { lastDay: 'Please select the last day' }),
    ...(!from && { from: 'Enter a start time' }),
    ...(!to && { to: 'Enter an end time' }),
  };
  if (Object.keys(missing).length > 0) return missing;

  const { eventStart, eventEnd } = fromEventFields(fields);
  const [start, end, now] = [new Date(eventStart), new Date(eventEnd), new Date()];
  if (start <= now) {
    const isToday = day === toFields(now)[0];
    return { [isToday ? 'from' : 'day']: 'The event must start in the future' };
  }
  if (start > getInOneYear(now)) return { day: 'The event can start at most 1 year from now' };
  if (isLonger && lastDay <= day) return { lastDay: 'The last day must be after the first day' };
  if (end <= start) {
    return { to: 'The event must end after it starts. Does it last several days?' };
  }
  if (end - start > MAX_DAYS * DAY) {
    return { lastDay: `The event can last at most ${MAX_DAYS} days` };
  }
  return {};
}
