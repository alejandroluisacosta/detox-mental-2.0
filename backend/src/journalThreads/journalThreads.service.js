import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';
import { JOINED_SELECT, mapJoinedRow } from '../journalEntries/journalEntries.service.js';

const THREAD_COLUMNS = 'id, name, topics, created_at, latest_activity_at';

const mapThread = (row, steps) => ({
  id: row.id,
  name: row.name,
  topics: row.topics ?? [],
  createdAt: row.created_at,
  latestActivityAt: row.latest_activity_at,
  stepCount: steps.length,
  steps,
});

/** The thread's Steps, oldest first, each shaped like a journal-entry response. */
export const listThreadSteps = async (client, userId, threadId) => {
  const { rows } = await client.query(
    `${JOINED_SELECT}
     WHERE e.user_id = $1 AND e.thread_id = $2
     ORDER BY e.created_at ASC, e.id ASC`,
    [userId, threadId],
  );
  return rows.map(mapJoinedRow);
};

/**
 * Starts a thread from one of the user's entries, which becomes Step 1.
 * Returns `{ thread }` or `{ error: 'entryNotFound' | 'entryInThread' }`.
 */
export const startJournalThreadForUser = async (userId, entryId, name, db = pool) =>
  withTransaction(db, async (client) => {
    const { rows: entries } = await client.query(
      `SELECT topics, thread_id FROM journal_entries
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [entryId, userId],
    );
    const entry = entries[0];
    if (!entry) return { error: 'entryNotFound', rollback: true };
    if (entry.thread_id) return { error: 'entryInThread', rollback: true };

    const { rows: threads } = await client.query(
      `INSERT INTO journal_threads (user_id, name, topics)
       VALUES ($1, $2, $3)
       RETURNING ${THREAD_COLUMNS}`,
      [userId, name, entry.topics],
    );
    const thread = threads[0];
    await client.query(
      `UPDATE journal_entries SET thread_id = $1
       WHERE id = $2 AND user_id = $3`,
      [thread.id, entryId, userId],
    );
    return { thread: mapThread(thread, await listThreadSteps(client, userId, thread.id)) };
  });
