import pool from '../db/db.js';
import { loadCompassContext } from '../compass/compassContext.js';
import {
  listPendingSuggestionsForMonthlyReflection,
  replacePendingSuggestions,
} from '../compass/compass.service.js';
import {
  countJournalEntriesInRange,
  listJournalEntriesInRange,
} from '../journalSummaries/journalSummaries.service.js';
import { getZonedParts } from '../journalSummaries/summaryWeek.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import { buildMonthFacts } from './monthFacts.js';
import { generateMonthlyReflectionContent } from './monthlyReflections.generation.js';
import {
  acknowledgeNotTherapy,
  getAcknowledgedAt,
  getMonthlyReflectionForUser,
  listEntriesForFacts,
  listReflectionHighlights,
  saveGeneratedMonthlyReflection,
} from './monthlyReflections.service.js';
import {
  getOpenReflectionMonth,
  MIN_ENTRIES_FOR_MONTHLY_REFLECTION,
  MONTHLY_REFLECTION_GENERATIONS,
} from './reflectionMonth.js';

const dbFor = (req) => req.db ?? pool;

export const getCurrentMonthlyReflectionFacts = async (req, res) => {
  const db = dbFor(req);
  const userId = req.user.id;
  try {
    const open = getOpenReflectionMonth(new Date());
    const [entries, previousMonthCount] = await Promise.all([
      listEntriesForFacts(userId, open.periodStart, open.periodEnd, db),
      countJournalEntriesInRange(userId, open.previousPeriodStart, open.periodStart, db),
    ]);
    return res.status(200).json({
      month: open.month,
      timezone: open.timezone,
      facts: buildMonthFacts({
        entries,
        previousMonthCount,
        daysSoFar: open.daysSoFar,
        timeZone: open.timezone,
        locale: localeFromRequest(req),
      }),
    });
  } catch (err) {
    console.error('[monthly-reflections GET facts]', err);
    return res.status(500).json({
      message: journalMessage(localeFromRequest(req), 'monthlyReflectionLoadFailed'),
    });
  }
};

const acknowledgementBody = (acknowledgedAt) => ({
  acknowledged: acknowledgedAt !== null,
  acknowledgedAt: acknowledgedAt ? acknowledgedAt.toISOString() : null,
});

export const getMonthlyReflectionAcknowledgement = async (req, res) => {
  try {
    const acknowledgedAt = await getAcknowledgedAt(req.user.id, dbFor(req));
    return res.status(200).json(acknowledgementBody(acknowledgedAt));
  } catch (err) {
    console.error('[monthly-reflections GET acknowledgement]', err);
    return res.status(500).json({
      message: journalMessage(localeFromRequest(req), 'monthlyReflectionLoadFailed'),
    });
  }
};

export const postMonthlyReflectionAcknowledgement = async (req, res) => {
  try {
    const acknowledgedAt = await acknowledgeNotTherapy(req.user.id, dbFor(req));
    return res.status(200).json(acknowledgementBody(acknowledgedAt));
  } catch (err) {
    console.error('[monthly-reflections POST acknowledgement]', err);
    return res.status(500).json({
      message: journalMessage(localeFromRequest(req), 'monthlyReflectionAcknowledgeFailed'),
    });
  }
};

const MAX_REFLECTION_TOPICS = 5;

const buildQuota = (used) => ({
  limit: MONTHLY_REFLECTION_GENERATIONS,
  used,
  remaining: Math.max(MONTHLY_REFLECTION_GENERATIONS - used, 0),
});

const availabilityFor = (used, entryCount) => {
  if (used >= MONTHLY_REFLECTION_GENERATIONS) {
    return { canGenerate: false, reason: 'quota_exhausted' };
  }
  if (entryCount < MIN_ENTRIES_FOR_MONTHLY_REFLECTION) {
    return { canGenerate: false, reason: 'not_enough_entries' };
  }
  return { canGenerate: true, reason: null };
};

/** Topic tags of the month's entries, most used first. */
const topicCounts = (entries) => {
  const counts = new Map();
  for (const entry of entries) {
    for (const topic of entry.topics ?? []) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return [...counts]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_REFLECTION_TOPICS);
};

/**
 * What the client sees of a stored reflection. Pattern entries become
 * positions in the month's entry list (one dot per entry), and "N of M"
 * is counted here, never taken from the model.
 */
const toReflectionPayload = (stored, highlights) => {
  if (!stored) return null;
  // Concern Flag: the client gets the flag and nothing else. This is the
  // single place the read path drops the analysis.
  if (stored.concern) {
    return {
      month: stored.month,
      locale: stored.locale,
      concern: true,
      generatedAt: stored.updatedAt,
    };
  }
  const position = new Map(stored.entries.map((entry, i) => [entry.id, i]));
  return {
    month: stored.month,
    locale: stored.locale,
    concern: false,
    opening: stored.opening,
    body: stored.body,
    socraticQuestion: stored.socraticQuestion,
    entryCount: stored.entries.length,
    entryDays: stored.entries.map((entry) => entry.day),
    topics: topicCounts(stored.entries),
    patterns: stored.patterns.map((pattern) => {
      const entryPositions = pattern.entryIds
        .map((id) => position.get(id))
        .filter((i) => i !== undefined)
        .sort((a, b) => a - b);
      return {
        title: pattern.title,
        detail: pattern.detail,
        entryCount: entryPositions.length,
        entryPositions,
      };
    }),
    highlights,
    goals: stored.goals.map(({ goal, status, line, evidence }) => ({ goal, status, line, evidence })),
    generatedAt: stored.updatedAt,
  };
};

/** What the stored reflection keeps outside its row: highlights and pending suggestions. */
const loadReflectionParts = async (userId, stored, db) => {
  // A Concern Flag month shows nothing to work on, whatever is stored.
  if (!stored || stored.concern) return { highlights: [], compassSuggestions: [] };
  const [highlights, compassSuggestions] = await Promise.all([
    listReflectionHighlights(userId, stored.id, db),
    listPendingSuggestionsForMonthlyReflection(userId, stored.id, db),
  ]);
  return { highlights, compassSuggestions };
};

const currentPayload = ({ open, stored, entryCount, highlights = [], compassSuggestions = [] }) => {
  const used = stored?.generationCount ?? 0;
  return {
    month: open.month,
    timezone: open.timezone,
    availability: availabilityFor(used, entryCount),
    quota: buildQuota(used),
    entryCount,
    minEntries: MIN_ENTRIES_FOR_MONTHLY_REFLECTION,
    reflection: toReflectionPayload(stored, highlights),
    compassSuggestions,
  };
};

export const getCurrentMonthlyReflection = async (req, res) => {
  const db = dbFor(req);
  const userId = req.user.id;
  try {
    const open = getOpenReflectionMonth(new Date());
    const [stored, entryCount, acknowledgedAt] = await Promise.all([
      getMonthlyReflectionForUser(userId, open.month, db),
      countJournalEntriesInRange(userId, open.periodStart, open.periodEnd, db),
      getAcknowledgedAt(userId, db),
    ]);
    const parts = await loadReflectionParts(userId, stored, db);
    return res.status(200).json({
      ...currentPayload({ open, stored, entryCount, ...parts }),
      // Whether the not-therapy notice was acknowledged, so the page needs no second request.
      acknowledged: acknowledgedAt !== null,
    });
  } catch (err) {
    console.error('[monthly-reflections GET current]', err);
    return res.status(500).json({
      message: journalMessage(localeFromRequest(req), 'monthlyReflectionLoadFailed'),
    });
  }
};

/**
 * Store the reflection's suggestions in place of earlier monthly ones.
 * The reflection is already saved, so a failure here is logged, not surfaced.
 */
const saveCompassSuggestions = async (userId, monthlyReflectionId, suggestions, db) => {
  try {
    return await replacePendingSuggestions(
      { userId, monthlyReflectionId, suggestions: suggestions ?? [] },
      db,
    );
  } catch (err) {
    console.error('[monthly-reflections compass save]', err);
    return [];
  }
};

const sendGenerationFailure = (res, locale, err) => {
  if (err.code === 'missing_hf_token') {
    return res.status(503).json({ message: journalMessage(locale, 'summaryServiceUnconfigured') });
  }
  if (err.code === 'summary_timeout') {
    return res.status(504).json({
      code: 'monthly_reflection_timeout',
      message: journalMessage(locale, 'monthlyReflectionTimeout'),
    });
  }
  return res.status(502).json({
    code: 'monthly_reflection_failed',
    message: journalMessage(locale, 'monthlyReflectionGenerateFailed'),
  });
};

const quotaExhausted = (res, locale) =>
  res.status(429).json({
    code: 'monthly_reflection_quota_exhausted',
    message: journalMessage(locale, 'monthlyReflectionQuotaExhausted'),
  });

/** Model call 1 for the open month: checks quota and entries, then stores the reflection. */
export const postCurrentMonthlyReflection = async (req, res) => {
  const db = dbFor(req);
  const userId = req.user.id;
  const locale = localeFromRequest(req);
  try {
    const open = getOpenReflectionMonth(new Date());
    const existing = await getMonthlyReflectionForUser(userId, open.month, db);
    if ((existing?.generationCount ?? 0) >= MONTHLY_REFLECTION_GENERATIONS) {
      return quotaExhausted(res, locale);
    }

    const entries = await listJournalEntriesInRange(userId, open.periodStart, open.periodEnd, db);
    if (entries.length < MIN_ENTRIES_FOR_MONTHLY_REFLECTION) {
      return res.status(422).json({
        code: 'monthly_reflection_need_entries',
        message: journalMessage(locale, 'monthlyReflectionNeedEntries', {
          minEntries: MIN_ENTRIES_FOR_MONTHLY_REFLECTION,
        }),
        entryCount: entries.length,
        minEntries: MIN_ENTRIES_FOR_MONTHLY_REFLECTION,
      });
    }

    const compass = await loadCompassContext(userId, new Date(), db);
    const abort = new AbortController();
    const onClose = () => abort.abort();
    req.on('close', onClose);
    let generated;
    try {
      generated = await generateMonthlyReflectionContent({
        entries,
        month: open.month,
        locale,
        compass,
        signal: abort.signal,
        complete: req.reflectionCompletion,
      });
    } catch (genErr) {
      console.error('[monthly-reflections POST generate]', genErr);
      return sendGenerationFailure(res, locale, genErr);
    } finally {
      req.removeListener('close', onClose);
    }

    const stored = await saveGeneratedMonthlyReflection({
      userId,
      month: open.month,
      locale,
      opening: generated.opening,
      body: generated.body,
      entries: entries.map((entry) => ({
        id: entry.id,
        day: getZonedParts(new Date(entry.createdAt), open.timezone).day,
        topics: entry.topics,
      })),
      patterns: generated.patterns,
      highlights: generated.highlights,
      goals: generated.goals,
      concern: generated.concern,
      limit: MONTHLY_REFLECTION_GENERATIONS,
      modelId: generated.modelId,
      socraticQuestion: generated.socraticQuestion,
    }, db);
    if (!stored) return quotaExhausted(res, locale);

    const compassSuggestions = await saveCompassSuggestions(
      userId,
      stored.id,
      generated.compassSuggestions,
      db,
    );
    const highlights = await listReflectionHighlights(userId, stored.id, db);
    return res.status(201).json(currentPayload({
      open,
      stored,
      entryCount: entries.length,
      highlights,
      compassSuggestions,
    }));
  } catch (err) {
    console.error('[monthly-reflections POST current]', err);
    return res.status(500).json({
      message: journalMessage(locale, 'monthlyReflectionCreateFailed'),
    });
  }
};
