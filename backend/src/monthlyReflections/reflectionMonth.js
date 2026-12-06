import {
  getZonedParts,
  SUMMARY_TIMEZONE,
  zonedLocalToUtc,
} from '../journalSummaries/summaryWeek.js';

/** A Monthly Reflection for month M opens on the 25th of M and stays open through the 24th of M+1. */
export const REFLECTION_OPENS_ON_DAY = 25;

const pad2 = (n) => String(n).padStart(2, '0');

const shiftMonth = ({ year, month }, delta) => {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

const monthStart = ({ year, month }, timeZone) =>
  zonedLocalToUtc(year, month, 1, 0, 0, 0, timeZone);

/** The month whose reflection is open at `now`, with its bounds and the previous month's, in the product timezone. */
export const getOpenReflectionMonth = (now = new Date(), timeZone = SUMMARY_TIMEZONE) => {
  const parts = getZonedParts(now, timeZone);
  const open = parts.day >= REFLECTION_OPENS_ON_DAY
    ? { year: parts.year, month: parts.month }
    : shiftMonth(parts, -1);
  return {
    month: `${open.year}-${pad2(open.month)}`,
    periodStart: monthStart(open, timeZone),
    periodEnd: monthStart(shiftMonth(open, 1), timeZone),
    previousPeriodStart: monthStart(shiftMonth(open, -1), timeZone),
    timezone: timeZone,
  };
};
