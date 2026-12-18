import {
  getZonedParts,
  pad2,
  SUMMARY_TIMEZONE,
  zonedLocalToUtc,
} from '../journalSummaries/summaryWeek.js';

/** A Monthly Reflection for month M opens on the 25th of M and stays open through the 24th of M+1. */
const REFLECTION_OPENS_ON_DAY = 25;

const shiftMonth = ({ year, month }, delta) => {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

const monthStart = ({ year, month }, timeZone) =>
  zonedLocalToUtc(year, month, 1, 0, 0, 0, timeZone);

/**
 * The month whose reflection is open at `now`, with its bounds and the previous
 * month's, in the product timezone. `daysSoFar` is the last day of that month
 * that has already started: today while the month runs, its last day after.
 */
export const getOpenReflectionMonth = (now = new Date(), timeZone = SUMMARY_TIMEZONE) => {
  const parts = getZonedParts(now, timeZone);
  const open = parts.day >= REFLECTION_OPENS_ON_DAY
    ? { year: parts.year, month: parts.month }
    : shiftMonth(parts, -1);
  const periodEnd = monthStart(shiftMonth(open, 1), timeZone);
  const lastDay = getZonedParts(new Date(periodEnd.getTime() - 1), timeZone).day;
  return {
    month: `${open.year}-${pad2(open.month)}`,
    periodStart: monthStart(open, timeZone),
    periodEnd,
    daysSoFar: now >= periodEnd ? lastDay : parts.day,
    previousPeriodStart: monthStart(shiftMonth(open, -1), timeZone),
    timezone: timeZone,
  };
};

/** Generating a Monthly Reflection needs at least this many entries in the month. */
export const MIN_ENTRIES_FOR_MONTHLY_REFLECTION = 2;

/** Generations allowed per user per month. Reading a stored reflection is free. */
export const MONTHLY_REFLECTION_GENERATIONS = 2;
