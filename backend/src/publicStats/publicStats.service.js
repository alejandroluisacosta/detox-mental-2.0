import pool from '../db/db.js';

// Built-in topics that may be counted publicly. 'private' and custom topic
// names (written by users) are never published.
export const PUBLIC_TOPICS = ['work', 'interpersonal', 'reflection', 'wisdom', 'worries', 'meditations'];

// People counts below this floor are reported as the floor.
export const MIN_PEOPLE_SHOWN = 3;

const startOfUtcMonth = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

const people = (count) => Math.max(MIN_PEOPLE_SHOWN, count);

/**
 * Aggregate journal counts safe to publish: totals, completed months and
 * built-in topics. Reads counts only, never entry content or user ids.
 */
export const getPublicStats = async (now = new Date(), db = pool) => {
  const [totalsResult, monthlyResult, topicsResult] = await Promise.all([
    db.query(
      `SELECT COUNT(*)::int AS entries,
              COUNT(DISTINCT e.user_id)::int AS journalers,
              (SELECT COUNT(*)::int FROM users WHERE deleted_at IS NULL) AS members
       FROM journal_entries e
       JOIN users u ON u.id = e.user_id
       WHERE u.deleted_at IS NULL`,
    ),
    db.query(
      `SELECT to_char(date_trunc('month', e.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
              COUNT(*)::int AS entries,
              COUNT(DISTINCT e.user_id)::int AS journalers
       FROM journal_entries e
       JOIN users u ON u.id = e.user_id
       WHERE u.deleted_at IS NULL AND e.created_at < $1
       GROUP BY 1
       ORDER BY 1`,
      [startOfUtcMonth(now)],
    ),
    db.query(
      `SELECT t.topic,
              COUNT(*)::int AS entries
       FROM journal_entries e
       JOIN users u ON u.id = e.user_id
       CROSS JOIN LATERAL unnest(e.topics) AS t(topic)
       WHERE u.deleted_at IS NULL AND t.topic = ANY($1)
       GROUP BY t.topic`,
      [PUBLIC_TOPICS],
    ),
  ]);

  const totals = totalsResult.rows[0];
  return {
    generatedAt: now.toISOString(),
    totals: {
      entries: totals.entries,
      journalers: people(totals.journalers),
      members: people(totals.members),
    },
    monthly: monthlyResult.rows.map((row) => ({
      month: row.month,
      entries: row.entries,
      journalers: people(row.journalers),
    })),
    topics: [...topicsResult.rows]
      .sort((a, b) => b.entries - a.entries)
      .map((row) => ({ topic: row.topic, entries: row.entries })),
  };
};
