import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';
import { deleteWritingIdeaForUser } from '../writingIdeas/writingIdeas.service.js';

const mapRow = (row) => ({
  id: row.id,
  content: row.content,
  topics: row.topics ?? [],
  createdAt: row.created_at,
});

export const createJournalEntry = async (userId, content, topics = [], db = pool) => {
  const { rows } = await db.query(
    `INSERT INTO journal_entries (user_id, content, topics)
     VALUES ($1, $2, $3)
     RETURNING id, content, topics, created_at`,
    [userId, content, topics],
  );
  return mapRow(rows[0]);
};

/**
 * Saves an entry and, when `writingIdeaId` names one of the user's Writing
 * Ideas, deletes that idea in the same transaction. An id the user does not
 * own deletes nothing. If the entry insert fails, the idea is kept.
 */
export const createJournalEntryFromIdea = async (
  { userId, content, topics = [], writingIdeaId },
  db = pool,
) =>
  withTransaction(db, async (client) => {
    const entry = await createJournalEntry(userId, content, topics, client);
    await deleteWritingIdeaForUser({ userId, ideaId: writingIdeaId }, client);
    return entry;
  });

export const listJournalEntriesForUser = async (userId, db = pool, filter = null) => {
  if (filter?.topic === 'meditations') {
    const { rows } = await db.query(
      `SELECT id, content, topics, created_at
       FROM journal_entries
       WHERE user_id = $1 AND $2 = ANY(topics)
       ORDER BY created_at DESC`,
      [userId, 'meditations'],
    );
    return rows.map(mapRow);
  }

  const { rows } = await db.query(
    `SELECT id, content, topics, created_at
     FROM journal_entries
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId],
  );
  return rows.map(mapRow);
};

/** The user's entries created in `[start, end)`, oldest first. */
export const listJournalEntriesInWindowForUser = async (userId, start, end, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, content, topics, created_at
     FROM journal_entries
     WHERE user_id = $1 AND created_at >= $2 AND created_at < $3
     ORDER BY created_at ASC`,
    [userId, start, end],
  );
  return rows.map(mapRow);
};

export const deleteJournalEntryForUser = async (userId, entryId, db = pool) => {
  const { rows } = await db.query(
    `DELETE FROM journal_entries
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [entryId, userId],
  );
  return rows[0]?.id ?? null;
};

export const updateJournalEntryTopicsForUser = async (userId, entryId, topics, db = pool) => {
  const { rows } = await db.query(
    `UPDATE journal_entries
     SET topics = $3
     WHERE id = $1 AND user_id = $2
     RETURNING id, content, topics, created_at`,
    [entryId, userId, topics],
  );
  return rows[0] ? mapRow(rows[0]) : null;
};
