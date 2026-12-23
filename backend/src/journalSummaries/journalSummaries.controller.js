import {
  buildQuotaPayload,
  getRollingEntryRange,
  getWeekBounds,
  MIN_ENTRIES_FOR_SUMMARY,
  SUMMARY_GENERATIONS_PER_WEEK,
  zonedDateString,
} from './summaryWeek.js';
import {
  listJournalEntriesInRange,
  countJournalEntriesInRange,
  getWeeklySummaryForUser,
  upsertWeeklySummary,
  reviseWeeklySummary,
  countRecentGenerateAttempts,
  countRecentReviseAttempts,
  recordGenerateAttempt,
  recordReviseAttempt,
  MAX_GENERATE_ATTEMPTS_IN_WINDOW,
  MAX_REVISE_ATTEMPTS_IN_WINDOW,
} from './journalSummaries.service.js';
import {
  generateWeeklySummaryContent,
  generateWeeklySummaryRevision,
} from './journalSummaries.generation.js';
import { parseRevisionComments } from './parseRevisionComments.js';
import pool from '../db/db.js';
import { loadCompassContext } from '../compass/compassContext.js';
import {
  countCompassItems,
  listPendingSuggestionsForSummary,
  replacePendingSuggestions,
} from '../compass/compass.service.js';
import { AppError, failsWith } from '../errors/AppError.js';
import { logError } from '../errors/logError.js';
import { localeFromRequest } from '../i18n/locale.js';

const dbFor = (req) => req.db ?? pool;

/**
 * Store the new suggestions in place of the summary's pending ones.
 * The summary is already saved, so a failure here is logged, not surfaced.
 */
const saveCompassSuggestions = async (req, summaryId, suggestions, db) => {
  try {
    return await replacePendingSuggestions(
      { userId: req.user.id, summaryId, suggestions: suggestions ?? [] },
      db,
    );
  } catch (err) {
    logError(req, 'compass_suggestions_save_failed', err);
    return [];
  }
};

const quotaExhausted = () => new AppError(429, 'summaryQuotaExhausted');

const feedbackExhausted = () => new AppError(429, 'summaryFeedbackExhausted');

const rateLimited = () =>
  new AppError(429, 'summaryTryLater', { code: 'summary_rate_limited' });

const generationFailure = (cause) => {
  if (cause.code === 'missing_hf_token') {
    return new AppError(503, 'summaryServiceUnconfigured', { cause });
  }
  if (cause.code === 'summary_timeout') {
    return new AppError(504, 'summaryTimeout', { cause });
  }
  return new AppError(502, 'summaryGenerateFailed', { cause });
};

const displayRange = (summary, range) => {
  if (!summary?.periodStart || !summary?.periodEnd) {
    return { weekStart: range.rangeStart, weekEnd: range.rangeEnd };
  }

  const periodEndMs = new Date(summary.periodEnd).getTime();
  const lastIncluded = Number.isNaN(periodEndMs)
    ? new Date()
    : new Date(periodEndMs - 1);

  return {
    weekStart: zonedDateString(new Date(summary.periodStart)),
    weekEnd: zonedDateString(lastIncluded),
  };
};

const buildCurrentPayload = async (userId, now = new Date(), db = pool) => {
  const quotaWeek = getWeekBounds(now);
  const range = getRollingEntryRange(now);
  const [entryCount, summary, compassItemCount] = await Promise.all([
    countJournalEntriesInRange(userId, range.periodStart, range.periodEnd, db),
    getWeeklySummaryForUser(userId, quotaWeek.weekStart, db),
    countCompassItems(userId, db),
  ]);
  const { weekStart, weekEnd } = displayRange(summary, range);
  const compassSuggestions = summary
    ? await listPendingSuggestionsForSummary(userId, summary.id, db)
    : [];

  return {
    weekStart,
    weekEnd,
    quota: buildQuotaPayload(summary?.generationCount ?? 0, now),
    entryCount,
    minEntries: MIN_ENTRIES_FOR_SUMMARY,
    summary,
    compassSuggestions,
    compassItemCount,
  };
};

export const getCurrentJournalSummary = failsWith('summaryLoadFailed', async (req, res) => {
  const payload = await buildCurrentPayload(req.user.id, new Date(), dbFor(req));
  return res.status(200).json(payload);
});

export const postCurrentJournalSummary = failsWith('summaryCreateFailed', async (req, res) => {
  const locale = localeFromRequest(req);
  const db = dbFor(req);
  const now = new Date();
  const quotaWeek = getWeekBounds(now);
  const range = getRollingEntryRange(now);

  const existing = await getWeeklySummaryForUser(
    req.user.id,
    quotaWeek.weekStart,
    db,
  );
  if ((existing?.generationCount ?? 0) >= SUMMARY_GENERATIONS_PER_WEEK) {
    throw quotaExhausted();
  }

  const recentAttempts = await countRecentGenerateAttempts(req.user.id, now, db);
  if (recentAttempts >= MAX_GENERATE_ATTEMPTS_IN_WINDOW) {
    throw rateLimited();
  }

  const entries = await listJournalEntriesInRange(
    req.user.id,
    range.periodStart,
    range.periodEnd,
    db,
  );

  if (entries.length < MIN_ENTRIES_FOR_SUMMARY) {
    throw new AppError(422, 'needEntries', {
      values: { minEntries: MIN_ENTRIES_FOR_SUMMARY },
    });
  }

  await recordGenerateAttempt(req.user.id, db);
  const compass = await loadCompassContext(req.user.id, now, db);

  const abort = new AbortController();
  const onClose = () => abort.abort();
  req.on('close', onClose);

  let generated;
  try {
    generated = await generateWeeklySummaryContent({
      entries,
      weekStart: range.rangeStart,
      weekEnd: range.rangeEnd,
      locale,
      signal: abort.signal,
      compass,
      complete: req.summaryCompletion,
    });
  } catch (genErr) {
    throw generationFailure(genErr);
  } finally {
    req.removeListener('close', onClose);
  }

  const summary = await upsertWeeklySummary({
    userId: req.user.id,
    weekStart: quotaWeek.weekStart,
    weekEnd: quotaWeek.weekEnd,
    periodStart: range.periodStart,
    periodEnd: range.periodEnd,
    summaryText: generated.summaryText,
    mainTopics: generated.mainTopics,
    bestQuote: generated.bestQuote,
    bestQuoteEntryId: generated.bestQuoteEntryId,
    socraticText: generated.socraticText,
    machiavelliText: generated.machiavelliText,
    entryCount: entries.length,
    modelId: generated.modelId,
    locale,
    limit: SUMMARY_GENERATIONS_PER_WEEK,
  }, db);

  if (!summary) {
    throw quotaExhausted();
  }

  const compassSuggestions = await saveCompassSuggestions(
    req,
    summary.id,
    generated.compassSuggestions,
    db,
  );

  return res.status(201).json({
    summary,
    weekStart: range.rangeStart,
    weekEnd: range.rangeEnd,
    compassSuggestions,
  });
});

export const postCurrentJournalSummaryRevision = failsWith('summaryReviseFailed', async (req, res) => {
  const locale = localeFromRequest(req);
  const db = dbFor(req);
  const now = new Date();
  const quotaWeek = getWeekBounds(now);
  const range = getRollingEntryRange(now);

  const existing = await getWeeklySummaryForUser(
    req.user.id,
    quotaWeek.weekStart,
    db,
  );
  if (!existing) {
    throw new AppError(404, 'summaryNotFound');
  }
  if (existing.feedbackCount >= 1) {
    throw feedbackExhausted();
  }

  const parsedComments = parseRevisionComments(req.body?.comments);
  if (!parsedComments.ok) {
    throw new AppError(400, 'summaryInvalidComments', { code: parsedComments.error });
  }

  const recentAttempts = await countRecentReviseAttempts(req.user.id, now, db);
  if (recentAttempts >= MAX_REVISE_ATTEMPTS_IN_WINDOW) {
    throw rateLimited();
  }

  const entries = await listJournalEntriesInRange(
    req.user.id,
    range.periodStart,
    range.periodEnd,
    db,
  );

  await recordReviseAttempt(req.user.id, db);
  const compass = await loadCompassContext(req.user.id, now, db);

  const abort = new AbortController();
  const onClose = () => abort.abort();
  req.on('close', onClose);

  let generated;
  try {
    generated = await generateWeeklySummaryRevision({
      entries,
      weekStart: range.rangeStart,
      weekEnd: range.rangeEnd,
      locale,
      generationCount: existing.generationCount,
      previousSummary: existing,
      comments: parsedComments.value,
      signal: abort.signal,
      compass,
      complete: req.summaryCompletion,
    });
  } catch (genErr) {
    throw generationFailure(genErr);
  } finally {
    req.removeListener('close', onClose);
  }

  const summary = await reviseWeeklySummary({
    userId: req.user.id,
    weekStart: quotaWeek.weekStart,
    summaryText: generated.summaryText,
    mainTopics: generated.mainTopics,
    bestQuote: generated.bestQuote,
    bestQuoteEntryId: generated.bestQuoteEntryId,
    socraticText: generated.socraticText,
    machiavelliText: generated.machiavelliText,
    entryCount: entries.length,
    modelId: generated.modelId,
    locale,
  }, db);

  if (!summary) {
    throw feedbackExhausted();
  }

  const compassSuggestions = await saveCompassSuggestions(
    req,
    summary.id,
    generated.compassSuggestions,
    db,
  );

  return res.status(201).json({
    summary,
    weekStart: range.rangeStart,
    weekEnd: range.rangeEnd,
    compassSuggestions,
  });
});
