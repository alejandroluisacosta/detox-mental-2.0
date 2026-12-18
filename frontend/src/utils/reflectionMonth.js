import { entryHash } from './entryLink.js';
import { formatLocaleDate } from './locale.js';

const parseMonth = (month) => {
  const [year, monthNumber] = String(month).split('-').map(Number);
  return { year, monthNumber };
};

/** Long month name for a `YYYY-MM` month, shifted by `offset` months ("noviembre", "November"). */
export const monthName = (month, locale, offset = 0) => {
  const { year, monthNumber } = parseMonth(month);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 15));
  return formatLocaleDate(date, locale, { month: 'long', timeZone: 'UTC' }) ?? '';
};

export const daysInMonth = (month) => {
  const { year, monthNumber } = parseMonth(month);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
};

/** Empty cells before the 1st in a calendar whose weeks start on Monday. */
export const leadingBlankDays = (month) => {
  const { year, monthNumber } = parseMonth(month);
  return (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
};

/** Short month name for a `YYYY-MM` month ("nov", "Nov"). */
export const shortMonthName = (month, locale) => {
  const { year, monthNumber } = parseMonth(month);
  const date = new Date(Date.UTC(year, monthNumber - 1, 15));
  return formatLocaleDate(date, locale, { month: 'short', timeZone: 'UTC' }) ?? '';
};

/** The month in four stretches of days: 1–7, 8–14, 15–21 and 22 to the end. */
export const monthWeeks = (month) => {
  const last = daysInMonth(month);
  return [[1, 7], [8, 14], [15, 21], [22, last]].map(([from, to]) => ({ from, to }));
};

/** Index into `monthWeeks` for a day of the month. */
export const weekOfDay = (day) => Math.min(3, Math.floor((day - 1) / 7));

/** "November 7" / "7 de noviembre" for a `YYYY-MM-DD` date. */
export const formatDayMonth = (date, locale) =>
  formatLocaleDate(`${date}T12:00:00Z`, locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }) ?? '';

/** Where "Read the full entry" goes: that entry in the journal history. */
export const entryHref = (entryId) => `/journal/history${entryHash(entryId)}`;

/** Anchor of the Monthly Reflection's Compass suggestions; the story's end slide scrolls to it. */
export const COMPASS_SUGGESTIONS_ID = 'monthly-compass-suggestions';
