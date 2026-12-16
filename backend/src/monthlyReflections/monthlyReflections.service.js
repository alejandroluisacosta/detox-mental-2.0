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
