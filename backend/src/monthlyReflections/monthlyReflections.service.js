import pool from '../db/db.js';

/** Creation times of a user's entries in [periodStart, periodEnd), oldest first. No entry text. */
export const listEntryTimesInRange = async (userId, periodStart, periodEnd, db = pool) => {
  const { rows } = await db.query(
    `SELECT created_at
     FROM journal_entries
     WHERE user_id = $1
       AND created_at >= $2
       AND created_at < $3
     ORDER BY created_at ASC`,
    [userId, periodStart, periodEnd],
  );
  return rows.map((row) => new Date(row.created_at));
};
