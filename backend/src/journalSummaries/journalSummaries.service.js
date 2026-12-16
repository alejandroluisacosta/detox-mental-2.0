import pool from '../db/db.js';

const toDateOnly = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value.slice(0, 10);
  return value;
};

const toIso = (value) => {
  if (value instanceof Date) return value.toISOString();
  return value;
};

const SUMMARY_RETURNING = `id, user_id, week_start, week_end, period_start, period_end,
            summary_text, main_topics, best_quote, best_quote_entry_id,
            socratic_text, machiavelli_text, entry_count, model_id, locale,
            generation_count, feedback_count, created_at`;

const mapSummaryRow = (row) => ({
  id: row.id,
  weekStart: toDateOnly(row.week_start),
  weekEnd: toDateOnly(row.week_end),
  periodStart: toIso(row.period_start),
  periodEnd: toIso(row.period_end),
  summaryText: row.summary_text,
  mainTopics: row.main_topics ?? [],
  bestQuote: row.best_quote,
  bestQuoteEntryId: row.best_quote_entry_id,
  socraticText: row.socratic_text,
  machiavelliText: row.machiavelli_text,
  entryCount: row.entry_count,
  modelId: row.model_id,
  locale: row.locale,
  generationCount: row.generation_count,
  feedbackCount: row.feedback_count ?? 0,
  createdAt: toIso(row.created_at),
});

export const listJournalEntriesInRange = async (
  userId,
  periodStart,
  periodEnd,
  db = pool,
) => {
  const { rows } = await db.query(
    `SELECT id, content, topics, prompt, created_at
     FROM journal_entries
     WHERE user_id = $1
       AND created_at >= $2
       AND created_at < $3
     ORDER BY created_at ASC`,
    [userId, periodStart, periodEnd],
  );
  return rows.map((row) => ({
    id: row.id,
    content: row.content,
    topics: row.topics ?? [],
    prompt: row.prompt ?? null,
    createdAt: row.created_at,
  }));
};

export const countJournalEntriesInRange = async (
  userId,
  periodStart,
  periodEnd,
  db = pool,
) => {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM journal_entries
     WHERE user_id = $1
       AND created_at >= $2
       AND created_at < $3`,
    [userId, periodStart, periodEnd],
  );
  return rows[0]?.count ?? 0;
};

export const getWeeklySummaryForUser = async (userId, weekStart, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${SUMMARY_RETURNING}
     FROM journal_weekly_summaries
     WHERE user_id = $1 AND week_start = $2`,
    [userId, weekStart],
  );
  return rows[0] ? mapSummaryRow(rows[0]) : null;
};

/**
 * Insert or replace the week's summary when quota remains.
 * Increments generation_count on conflict; returns null when the limit is spent.
 */
export const upsertWeeklySummary = async ({
  userId,
  weekStart,
  weekEnd,
  periodStart,
  periodEnd,
  summaryText,
  mainTopics,
  bestQuote,
  bestQuoteEntryId,
  socraticText,
  machiavelliText,
  entryCount,
  modelId,
  locale,
  limit,
}, db = pool) => {
  const { rows } = await db.query(
    `INSERT INTO journal_weekly_summaries (
       user_id, week_start, week_end, period_start, period_end,
       summary_text, main_topics, best_quote, best_quote_entry_id,
       socratic_text, machiavelli_text, entry_count, model_id, locale
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     ON CONFLICT (user_id, week_start) DO UPDATE SET
       week_end = EXCLUDED.week_end,
       period_start = EXCLUDED.period_start,
       period_end = EXCLUDED.period_end,
       summary_text = EXCLUDED.summary_text,
       main_topics = EXCLUDED.main_topics,
       best_quote = EXCLUDED.best_quote,
       best_quote_entry_id = EXCLUDED.best_quote_entry_id,
       socratic_text = EXCLUDED.socratic_text,
       machiavelli_text = EXCLUDED.machiavelli_text,
       entry_count = EXCLUDED.entry_count,
       model_id = EXCLUDED.model_id,
       locale = EXCLUDED.locale,
       generation_count = journal_weekly_summaries.generation_count + 1,
       feedback_count = 0,
       created_at = NOW()
     WHERE journal_weekly_summaries.generation_count < $15
     RETURNING ${SUMMARY_RETURNING}`,
    [
      userId,
      weekStart,
      weekEnd,
      periodStart,
      periodEnd,
      summaryText,
      mainTopics,
      bestQuote,
      bestQuoteEntryId,
      socraticText,
      machiavelliText,
      entryCount,
      modelId,
      locale,
      limit,
    ],
  );
  return rows[0] ? mapSummaryRow(rows[0]) : null;
};

/**
 * Replace the displayed summary text when its one feedback slot is unused.
 * Does not increment generation_count. Returns null when the slot is spent.
 */
export const reviseWeeklySummary = async ({
  userId,
  weekStart,
  summaryText,
  mainTopics,
  bestQuote,
  bestQuoteEntryId,
  socraticText,
  machiavelliText,
  entryCount,
  modelId,
  locale,
}, db = pool) => {
  const { rows } = await db.query(
    `UPDATE journal_weekly_summaries
     SET summary_text = $3,
         main_topics = $4,
         best_quote = $5,
         best_quote_entry_id = $6,
         socratic_text = $7,
         machiavelli_text = $8,
         entry_count = $9,
         model_id = $10,
         locale = $11,
         feedback_count = 1,
         created_at = NOW()
     WHERE user_id = $1
       AND week_start = $2
       AND feedback_count = 0
     RETURNING ${SUMMARY_RETURNING}`,
    [
      userId,
      weekStart,
      summaryText,
      mainTopics,
      bestQuote,
      bestQuoteEntryId,
      socraticText,
      machiavelliText,
      entryCount,
      modelId,
      locale,
    ],
  );
  return rows[0] ? mapSummaryRow(rows[0]) : null;
};

export const GENERATE_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
export const GENERATE_ATTEMPT_KIND = 'generate';
export const REVISE_ATTEMPT_KIND = 'revise';
export const MAX_GENERATE_ATTEMPTS_IN_WINDOW = 3;
export const MAX_REVISE_ATTEMPTS_IN_WINDOW = 3;

const countRecentAttempts = async (
  userId,
  kind,
  now = new Date(),
  db = pool,
) => {
  const since = new Date(now.getTime() - GENERATE_ATTEMPT_WINDOW_MS);
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM journal_summary_generate_attempts
     WHERE user_id = $1 AND kind = $2 AND created_at >= $3`,
    [userId, kind, since],
  );
  return rows[0]?.count ?? 0;
};

const recordAttempt = async (userId, kind, db = pool) => {
  await db.query(
    `INSERT INTO journal_summary_generate_attempts (user_id, kind) VALUES ($1, $2)`,
    [userId, kind],
  );
};

export const countRecentGenerateAttempts = (userId, now, db = pool) =>
  countRecentAttempts(userId, GENERATE_ATTEMPT_KIND, now, db);

export const countRecentReviseAttempts = (userId, now, db = pool) =>
  countRecentAttempts(userId, REVISE_ATTEMPT_KIND, now, db);

export const recordGenerateAttempt = (userId, db = pool) =>
  recordAttempt(userId, GENERATE_ATTEMPT_KIND, db);

export const recordReviseAttempt = (userId, db = pool) =>
  recordAttempt(userId, REVISE_ATTEMPT_KIND, db);
