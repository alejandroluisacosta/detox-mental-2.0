import pool from '../db/db.js';
import { withTransaction } from '../db/transaction.js';

/**
 * A user's entries in [periodStart, periodEnd), oldest first, for computing
 * month facts. The text is for server-side aggregation only.
 */
export const listEntriesForFacts = async (userId, periodStart, periodEnd, db = pool) => {
  const { rows } = await db.query(
    `SELECT created_at, content, topics
     FROM journal_entries
     WHERE user_id = $1
       AND created_at >= $2
       AND created_at < $3
     ORDER BY created_at ASC`,
    [userId, periodStart, periodEnd],
  );
  return rows.map((row) => ({
    createdAt: new Date(row.created_at),
    content: row.content,
    topics: row.topics ?? [],
  }));
};

/** When the user acknowledged the not-therapy notice, or null if never. */
export const getAcknowledgedAt = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT acknowledged_at
     FROM monthly_reflection_acknowledgements
     WHERE user_id = $1`,
    [userId],
  );
  return rows[0] ? new Date(rows[0].acknowledged_at) : null;
};

/** Records the acknowledgement once; later calls keep the first time. */
export const acknowledgeNotTherapy = async (userId, db = pool) => {
  await db.query(
    `INSERT INTO monthly_reflection_acknowledgements (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );
  return getAcknowledgedAt(userId, db);
};

const REFLECTION_COLUMNS = `id, user_id, month, locale, generation_count, opening, body,
  entries, patterns, goals, concern, model_id, socratic_question, created_at, updated_at`;

const mapReflectionRow = (row) => ({
  id: row.id,
  month: row.month,
  locale: row.locale,
  generationCount: row.generation_count,
  opening: row.opening,
  body: row.body,
  entries: row.entries ?? [],
  patterns: row.patterns ?? [],
  goals: row.goals ?? [],
  concern: row.concern === true,
  modelId: row.model_id,
  socraticQuestion: row.socratic_question ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** The user's stored Monthly Reflection for `month` (YYYY-MM), or null. */
export const getMonthlyReflectionForUser = async (userId, month, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${REFLECTION_COLUMNS}
     FROM monthly_reflections
     WHERE user_id = $1 AND month = $2`,
    [userId, month],
  );
  return rows[0] ? mapReflectionRow(rows[0]) : null;
};

/**
 * Store a generated reflection, replacing the month's previous one and
 * counting the generation. Returns null when the month's quota is spent.
 */
export const upsertMonthlyReflection = async ({
  userId,
  month,
  locale,
  opening,
  body,
  entries,
  patterns,
  concern = false,
  limit,
  modelId,
  socraticQuestion = null,
}, db = pool) => {
  const { rows } = await db.query(
    `INSERT INTO monthly_reflections (
       user_id, month, locale, opening, body, entries, patterns, model_id, concern,
       socratic_question
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $9, $10, $11)
     ON CONFLICT (user_id, month) DO UPDATE SET
       locale = EXCLUDED.locale,
       opening = EXCLUDED.opening,
       body = EXCLUDED.body,
       entries = EXCLUDED.entries,
       patterns = EXCLUDED.patterns,
       model_id = EXCLUDED.model_id,
       concern = EXCLUDED.concern,
       socratic_question = EXCLUDED.socratic_question,
       generation_count = monthly_reflections.generation_count + 1,
       updated_at = NOW()
     WHERE monthly_reflections.generation_count < $8
     RETURNING ${REFLECTION_COLUMNS}`,
    [
      userId,
      month,
      locale,
      opening,
      body,
      JSON.stringify(entries),
      JSON.stringify(patterns),
      limit,
      modelId,
      concern,
      socraticQuestion,
    ],
  );
  return rows[0] ? mapReflectionRow(rows[0]) : null;
};

const toDateString = (value) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

/** The reflection's Highlighted Entries in order; `entryId` is null once the entry is gone. */
export const listReflectionHighlights = async (userId, reflectionId, db = pool) => {
  const { rows } = await db.query(
    `SELECT entry_id, entry_date, quote, reason, why
     FROM monthly_reflection_highlights
     WHERE user_id = $1 AND reflection_id = $2
     ORDER BY position ASC`,
    [userId, reflectionId],
  );
  return rows.map((row) => ({
    entryId: row.entry_id ?? null,
    date: toDateString(row.entry_date),
    quote: row.quote,
    reason: row.reason,
    why: row.why,
  }));
};

/**
 * Store a generated reflection with its highlights and Goal progress in one
 * transaction, replacing the month's previous ones. Returns null (and stores
 * nothing) when the month's quota is spent.
 */
export const saveGeneratedMonthlyReflection = async (
  { highlights = [], goals = [], ...reflection },
  db = pool,
) =>
  withTransaction(db, async (client) => {
    const stored = await upsertMonthlyReflection(reflection, client);
    if (!stored) return { stored: null, rollback: true };

    await client.query(
      `DELETE FROM monthly_reflection_highlights
       WHERE user_id = $1 AND reflection_id = $2`,
      [reflection.userId, stored.id],
    );
    for (const [position, highlight] of highlights.entries()) {
      await client.query(
        `INSERT INTO monthly_reflection_highlights
           (reflection_id, user_id, position, entry_id, entry_date, quote, reason, why)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          stored.id,
          reflection.userId,
          position,
          highlight.entryId,
          highlight.entryDate,
          highlight.quote,
          highlight.reason,
          highlight.why,
        ],
      );
    }
    const { rows } = await client.query(
      `UPDATE monthly_reflections
       SET goals = $3::jsonb
       WHERE id = $2 AND user_id = $1
       RETURNING ${REFLECTION_COLUMNS}`,
      [reflection.userId, stored.id, JSON.stringify(goals)],
    );
    return { stored: mapReflectionRow(rows[0]) };
  }).then((result) => result.stored);
