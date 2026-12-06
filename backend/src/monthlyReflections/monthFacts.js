import { getZonedParts } from '../journalSummaries/summaryWeek.js';

/** The longest run of days without an entry between two writing days. */
const longestGap = (days) =>
  days.slice(1).reduce((gap, day, i) => Math.max(gap, day - days[i] - 1), 0);

/** Fact-slide data for one month, built from entry metadata only. */
export const buildMonthFacts = ({ entryTimes, previousMonthCount, timeZone }) => {
  const daysWritten = [...new Set(entryTimes.map((time) => getZonedParts(time, timeZone).day))]
    .sort((a, b) => a - b);
  return {
    count: {
      entryCount: entryTimes.length,
      daysWritten,
      previousMonthCount,
      longestGap: longestGap(daysWritten),
    },
  };
};
