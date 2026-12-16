import { getZonedParts } from '../journalSummaries/summaryWeek.js';

/** The longest run of days without an entry, from the 1st through `daysSoFar`. */
const longestGap = (days, daysSoFar) =>
  [...days, daysSoFar + 1].reduce(
    ({ gap, previous }, day) => ({ gap: Math.max(gap, day - previous - 1), previous: day }),
    { gap: 0, previous: 0 },
  ).gap;

/** Fact-slide data for one month, built from entry metadata only. */
export const buildMonthFacts = ({ entryTimes, previousMonthCount, daysSoFar, timeZone }) => {
  const daysWritten = [...new Set(entryTimes.map((time) => getZonedParts(time, timeZone).day))]
    .sort((a, b) => a - b);
  return {
    count: {
      entryCount: entryTimes.length,
      daysWritten,
      previousMonthCount,
      longestGap: longestGap(daysWritten, daysSoFar),
    },
  };
};
