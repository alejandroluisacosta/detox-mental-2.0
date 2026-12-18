import { getZonedParts, pad2 } from '../journalSummaries/summaryWeek.js';
import { STOPWORDS } from './stopwords.js';

const WORDS_PER_BOOK_PAGE = 400;
const WORDS_PER_READING_MINUTE = 230;
/** Below this many entries, "when you write" is not a habit yet. */
const MIN_ENTRIES_FOR_RHYTHM = 2;
/** A word must come back at least this often to count as repeated. */
const MIN_REPEATS = 2;
/** Shorter tokens are almost always function words or initials. */
const MIN_WORD_LENGTH = 3;

/**
 * Parts of the day in local (Madrid) hours, in display order. Each part starts
 * at `from` and runs until the next part starts.
 */
const PARTS_OF_DAY = [
  { part: 'morning', from: 6, to: 12 },
  { part: 'afternoon', from: 12, to: 20 },
  { part: 'night', from: 20, to: 24 },
  { part: 'lateNight', from: 0, to: 6 },
];

const ISO_WEEKDAY = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const WEEKEND = new Set([6, 7]);

const countWords = (text) => {
  const trimmed = (text ?? '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

/** The longest run of days without an entry, from the 1st through `daysSoFar`. */
const longestGap = (days, daysSoFar) =>
  [...days, daysSoFar + 1].reduce(
    ({ gap, previous }, day) => ({ gap: Math.max(gap, day - previous - 1), previous: day }),
    { gap: 0, previous: 0 },
  ).gap;

/** Highest count wins; ties go to the key seen first. */
const topEntry = (counts) =>
  [...counts.entries()].reduce((best, entry) => (entry[1] > best[1] ? entry : best));

const tally = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

const buildWords = (entries) => {
  const lengths = entries.map((entry) => ({ ...entry, words: countWords(entry.content) }));
  const total = lengths.reduce((sum, entry) => sum + entry.words, 0);
  if (total === 0) return undefined;
  const longest = lengths.reduce((a, b) => (b.words > a.words ? b : a));
  const { year, month, day } = longest.local;
  return {
    total,
    bookPages: Math.round(total / WORDS_PER_BOOK_PAGE),
    readMinutes: Math.max(1, Math.round(total / WORDS_PER_READING_MINUTE)),
    longestEntry: { date: `${year}-${pad2(month)}-${pad2(day)}`, words: longest.words },
  };
};

const partOfDay = (hour) => PARTS_OF_DAY.find(({ from, to }) => hour >= from && hour < to).part;

const buildRhythm = (entries) => {
  if (entries.length < MIN_ENTRIES_FOR_RHYTHM) return undefined;
  const parts = entries.map(({ local }) => ({ part: partOfDay(local.hour), local }));
  const partCounts = tally(parts.map(({ part }) => part));
  const partsOfDay = Object.fromEntries(
    PARTS_OF_DAY.map(({ part }) => [part, partCounts.get(part) ?? 0]),
  );
  const [dominantPart] = topEntry(new Map(Object.entries(partsOfDay)));

  // The usual time is the (lower) median time of the entries in the dominant part.
  const minutes = parts
    .filter(({ part }) => part === dominantPart)
    .map(({ local }) => local.hour * 60 + local.minute)
    .sort((a, b) => a - b);
  const median = minutes[Math.floor((minutes.length - 1) / 2)];

  const weekdays = entries.map(({ local }) => ISO_WEEKDAY[local.weekday]);
  const weekdayCounts = tally([...weekdays].sort((a, b) => a - b));
  const [weekday, count] = topEntry(weekdayCounts);

  return {
    partsOfDay,
    dominantPart,
    usualTime: `${pad2(Math.floor(median / 60))}:${pad2(median % 60)}`,
    topWeekday: { weekday, count },
    weekendCount: weekdays.filter((day) => WEEKEND.has(day)).length,
  };
};

const buildTopics = (entries) => {
  const counts = tally(entries.flatMap((entry) => [...new Set(entry.topics ?? [])]));
  if (counts.size === 0) return undefined;
  const perTopic = [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count);
  return { topicOfMonth: perTopic[0].topic, perTopic };
};

/** The month's most repeated word outside the locale's stopwords. Only the word leaves here. */
const mostRepeatedWord = (entries, locale) => {
  const stopwords = STOPWORDS[locale] ?? STOPWORDS.en;
  const tokens = entries.flatMap((entry) =>
    (entry.content ?? '')
      .normalize('NFC')
      .toLocaleLowerCase(locale)
      .replace(/’/g, "'")
      .match(/[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+)*/gu) ?? [],
  );
  const counts = tally(
    tokens.filter((token) => [...token].length >= MIN_WORD_LENGTH && !stopwords.has(token)),
  );
  if (counts.size === 0) return undefined;
  const [word, count] = topEntry(counts);
  return count >= MIN_REPEATS ? word : undefined;
};

const withoutAbsent = (groups) =>
  Object.fromEntries(Object.entries(groups).filter(([, value]) => value !== undefined));

/**
 * Fact-slide data for one month. Entry text is read only to aggregate it; the
 * result never carries it, apart from the single most repeated word. Groups
 * without enough data are left out.
 */
export const buildMonthFacts = ({ entries, previousMonthCount, daysSoFar, timeZone, locale }) => {
  const local = entries.map((entry) => ({
    ...entry,
    local: getZonedParts(entry.createdAt, timeZone),
  }));
  const daysWritten = [...new Set(local.map((entry) => entry.local.day))].sort((a, b) => a - b);
  return withoutAbsent({
    count: {
      entryCount: entries.length,
      daysWritten,
      previousMonthCount,
      longestGap: longestGap(daysWritten, daysSoFar),
    },
    words: buildWords(local),
    rhythm: buildRhythm(local),
    topics: buildTopics(local),
    repeatedWord: mostRepeatedWord(local, locale),
  });
};
