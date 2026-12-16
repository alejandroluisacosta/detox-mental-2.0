import pool from '../db/db.js';

const mapRow = (row) => ({
  id: row.id,
  content: row.content,
  topics: row.topics ?? [],
  prompt: row.prompt ?? null,
  createdAt: row.created_at,
});

/** `prompt` is the question the entry answers (Write composer), or null. */
export const createJournalEntry = async (userId, content, topics = [], db = pool, prompt = null) => {
  const { rows } = await db.query(
    `INSERT INTO journal_entries (user_id, content, topics, prompt)
     VALUES ($1, $2, $3, $4)
     RETURNING id, content, topics, prompt, created_at`,
    [userId, content, topics, prompt],
  );
  return mapRow(rows[0]);
};

export const listJournalEntriesForUser = async (userId, db = pool, filter = null) => {
  if (filter?.topic === 'meditations') {
    const { rows } = await db.query(
      `SELECT id, content, topics, prompt, created_at
       FROM journal_entries
       WHERE user_id = $1 AND $2 = ANY(topics)
       ORDER BY created_at DESC`,
      [userId, 'meditations'],
    );
    return rows.map(mapRow);
  }

  const { rows } = await db.query(
    `SELECT id, content, topics, prompt, created_at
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
    `SELECT id, content, topics, prompt, created_at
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
     RETURNING id, content, topics, prompt, created_at`,
    [entryId, userId, topics],
  );
  return rows[0] ? mapRow(rows[0]) : null;
};
