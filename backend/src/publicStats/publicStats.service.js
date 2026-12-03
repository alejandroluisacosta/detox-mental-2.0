import pool from '../db/db.js';

// Built-in topics that may be counted publicly. 'private' and custom topic
// names (written by users) are never published.
export const PUBLIC_TOPICS = ['work', 'interpersonal', 'reflection', 'wisdom', 'worries', 'meditations'];

// Any count drawn from fewer people than this is withheld, so no one can be
// singled out from a small group.
export const MIN_GROUP_SIZE = 10;

const startOfUtcMonth = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

const shown = (journalers, value) => (journalers >= MIN_GROUP_SIZE ? value : null);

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
              COUNT(*)::int AS entries,
              COUNT(DISTINCT e.user_id)::int AS journalers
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
    minGroupSize: MIN_GROUP_SIZE,
    totals: {
      entries: shown(totals.journalers, totals.entries),
      journalers: shown(totals.journalers, totals.journalers),
      members: totals.members,
    },
    monthly: monthlyResult.rows.map((row) => ({
      month: row.month,
      entries: shown(row.journalers, row.entries),
      journalers: shown(row.journalers, row.journalers),
    })),
    topics: topicsResult.rows
      .filter((row) => row.journalers >= MIN_GROUP_SIZE)
      .sort((a, b) => b.entries - a.entries)
      .map((row) => ({ topic: row.topic, entries: row.entries })),
  };
};
