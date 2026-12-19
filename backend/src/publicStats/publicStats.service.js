import pool from '../db/db.js';

// Built-in topics that may be counted publicly. 'private' and custom topic
// names (written by users) are never published.
export const PUBLIC_TOPICS = ['work', 'interpersonal', 'reflection', 'wisdom', 'worries', 'meditations', 'books', 'podcasts'];

const startOfUtcMonth = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

/**
 * Aggregate journal counts safe to publish: totals, completed months and
 * built-in topics. Reads counts only, never entry content or user ids.
 */
export const getPublicStats = async (now = new Date(), db = pool) => {
  const [totalsResult, monthlyResult, topicsResult] = await Promise.all([
    db.query(
      `SELECT COUNT(*)::int AS entries,
              COUNT(DISTINCT e.user_id)::int AS journalers,
              (SELECT COUNT(*)::int FROM users WHERE deleted_at IS NULL) AS members,
              to_char(date_trunc('month', MIN(e.created_at) AT TIME ZONE 'UTC'), 'YYYY-MM') AS first_month
       FROM journal_entries e
       JOIN users u ON u.id = e.user_id
       WHERE u.deleted_at IS NULL`,
    ),
    db.query(
      `SELECT to_char(date_trunc('month', e.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
              COUNT(*)::int AS entries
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
      journalers: totals.journalers,
      members: totals.members,
      // Month of the earliest counted entry, current month included; null when there are none.
      firstMonth: totals.first_month,
    },
    monthly: monthlyResult.rows.map((row) => ({ month: row.month, entries: row.entries })),
    topics: [...topicsResult.rows]
      .sort((a, b) => b.entries - a.entries)
      .map((row) => ({ topic: row.topic, entries: row.entries })),
  };
};
