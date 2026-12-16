import pool from '../db/db.js';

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
