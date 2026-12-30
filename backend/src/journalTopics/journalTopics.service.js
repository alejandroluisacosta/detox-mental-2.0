import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';

const mapRow = (row) => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at,
});

export const listCustomTopicsForUser = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, name, created_at
     FROM journal_custom_topics
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId],
  );
  return rows.map(mapRow);
};

export const listCustomTopicsWithEntryCounts = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT t.id, t.name, t.created_at,
       (SELECT COUNT(*)::int FROM journal_entries e
        WHERE e.user_id = t.user_id AND t.name = ANY(e.topics)) AS entry_count
     FROM journal_custom_topics t
     WHERE t.user_id = $1
     ORDER BY t.created_at ASC`,
    [userId],
  );
  return rows.map((row) => ({ ...mapRow(row), entryCount: row.entry_count }));
};

export const countCustomTopicsForUser = async (userId) => {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM journal_custom_topics
     WHERE user_id = $1`,
    [userId],
  );
  return rows[0]?.count ?? 0;
};

export const createCustomTopic = async (userId, name) => {
  const { rows } = await pool.query(
    `INSERT INTO journal_custom_topics (user_id, name)
     VALUES ($1, $2)
     RETURNING id, name, created_at`,
    [userId, name],
  );
  return mapRow(rows[0]);
};

export const renameCustomTopic = async (userId, topicId, newName, db = pool) => {
  const { topic } = await withTransaction(db, async (client) => {
    const { rows: existing } = await client.query(
      `SELECT id, name, created_at
       FROM journal_custom_topics
       WHERE id = $2 AND user_id = $1
       FOR UPDATE`,
      [userId, topicId],
    );
    const current = existing[0];
    if (!current) return { topic: null, rollback: true };
    if (current.name === newName) return { topic: mapRow(current) };

    const { rows } = await client.query(
      `UPDATE journal_custom_topics
       SET name = $3
       WHERE id = $2 AND user_id = $1
       RETURNING id, name, created_at`,
      [userId, topicId, newName],
    );

    // Threads before entries, the order retagging a thread locks them in. It also
    // makes a Step being added either finish first or copy the new name.
    await client.query(
      `UPDATE journal_threads
       SET topics = array_replace(topics, $2, $3)
       WHERE user_id = $1 AND topics @> ARRAY[$2]::text[]`,
      [userId, current.name, newName],
    );
    await client.query(
      `UPDATE journal_entries
       SET topics = array_replace(topics, $2, $3)
       WHERE user_id = $1 AND topics @> ARRAY[$2]::text[]`,
      [userId, current.name, newName],
    );

    return { topic: mapRow(rows[0]) };
  });
  return topic;
};

export const deleteCustomTopic = async (userId, topicId, db = pool) => {
  const result = await withTransaction(db, async (client) => {
    const { rows } = await client.query(
      `DELETE FROM journal_custom_topics
       WHERE id = $2 AND user_id = $1
       RETURNING name`,
      [userId, topicId],
    );
    if (!rows[0]) return { rollback: true, deleted: false };

    // Threads before entries, the lock order renameCustomTopic uses.
    await client.query(
      `UPDATE journal_threads
       SET topics = array_remove(topics, $2)
       WHERE user_id = $1 AND topics @> ARRAY[$2]::text[]`,
      [userId, rows[0].name],
    );
    await client.query(
      `UPDATE journal_entries
       SET topics = array_remove(topics, $2)
       WHERE user_id = $1 AND topics @> ARRAY[$2]::text[]`,
      [userId, rows[0].name],
    );
    return { deleted: true };
  });
  return result.deleted;
};
