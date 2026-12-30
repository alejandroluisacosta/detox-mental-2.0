import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';

const toIso = (value) => (value instanceof Date ? value.toISOString() : value);

const COLUMNS = 'id, content, created_at, updated_at';

const mapIdea = (row) => ({
  id: row.id,
  content: row.content,
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
});

export const listWritingIdeas = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM writing_ideas
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows.map(mapIdea);
};

/**
 * Runs `fn(client)` in a transaction holding this user's Writing Ideas lock,
 * so a capped write's COUNT(*) cannot race another create or restore.
 */
const withUserLock = (userId, db, fn) =>
  withTransaction(db, async (client) => {
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext('writing_ideas'), hashtext($1))`,
      [userId],
    );
    return fn(client);
  });

/** Insert unless the user already has `limit` ideas. Returns null at the cap. */
export const createWritingIdea = async ({ userId, content, limit }, db = pool) =>
  withUserLock(userId, db, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO writing_ideas (user_id, content)
       SELECT $1, $2
       WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $3
       RETURNING ${COLUMNS}`,
      [userId, content, limit],
    );
    return rows[0] ? mapIdea(rows[0]) : null;
  });

/** Rewords an idea the user owns. Returns null when the user owns no such idea. */
export const updateWritingIdeaForUser = async ({ userId, ideaId, content }, db = pool) => {
  const { rows } = await db.query(
    `UPDATE writing_ideas
     SET content = $3, updated_at = NOW()
     WHERE id = $2 AND user_id = $1
     RETURNING ${COLUMNS}`,
    [userId, ideaId, content],
  );
  return rows[0] ? mapIdea(rows[0]) : null;
};

/**
 * Erases an idea at once, so its text never outlives the delete. Returns the
 * erased idea, the only copy an undo can restore from, or null when the user
 * owns no such idea.
 */
export const deleteWritingIdeaForUser = async ({ userId, ideaId }, db = pool) => {
  const { rows } = await db.query(
    `DELETE FROM writing_ideas
     WHERE id = $2 AND user_id = $1
     RETURNING ${COLUMNS}`,
    [userId, ideaId],
  );
  return rows[0] ? mapIdea(rows[0]) : null;
};

/**
 * Undo of a delete: stores the idea again under its old id and creation time
 * (never in the future, which would pin it to the top of the list). Still
 * capped at `limit`. An id already in use, by anyone, is 'id_taken'.
 * @returns {Promise<{ status: 'restored', idea: object }
 *   | { status: 'id_taken' | 'cap_reached' }>}
 */
export const restoreWritingIdeaForUser = async (
  { userId, ideaId, content, createdAt, limit },
  db = pool,
) => {
  try {
    return await withUserLock(userId, db, async (client) => {
      const { rows } = await client.query(
        `INSERT INTO writing_ideas (id, user_id, content, created_at)
         SELECT $2, $1, $3, LEAST($4, NOW())
         WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $5
         RETURNING ${COLUMNS}`,
        [userId, ideaId, content, createdAt, limit],
      );
      return rows[0] ? { status: 'restored', idea: mapIdea(rows[0]) } : { status: 'cap_reached' };
    });
  } catch (err) {
    if (err.code === '23505') return { status: 'id_taken' };
    throw err;
  }
};
