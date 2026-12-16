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
