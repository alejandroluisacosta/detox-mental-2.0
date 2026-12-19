import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';
import { WRITING_IDEA_LIMITS } from './parseWritingIdea.js';

const UNDO_SECONDS = WRITING_IDEA_LIMITS.undoSeconds;

const toIso = (value) => (value instanceof Date ? value.toISOString() : value);

const COLUMNS = 'id, content, created_at, updated_at';

const mapIdea = (row) => ({
  id: row.id,
  content: row.content,
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
});

const LIVE = 'deleted_at IS NULL';

export const listWritingIdeas = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM writing_ideas
     WHERE user_id = $1 AND ${LIVE}
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows.map(mapIdea);
};

/** Drops the user's deleted ideas whose undo window has passed. */
const purgeExpiredDeletes = (userId, db) =>
  db.query(
    `DELETE FROM writing_ideas
     WHERE user_id = $1 AND deleted_at < NOW() - make_interval(secs => $2)`,
    [userId, UNDO_SECONDS],
  );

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

/** Insert unless the user already has `limit` live ideas. Returns null at the cap. */
export const createWritingIdea = async ({ userId, content, limit }, db = pool) =>
  withUserLock(userId, db, async (client) => {
    await purgeExpiredDeletes(userId, client);
    const { rows } = await client.query(
      `INSERT INTO writing_ideas (user_id, content)
       SELECT $1, $2
       WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1 AND ${LIVE}) < $3
       RETURNING ${COLUMNS}`,
      [userId, content, limit],
    );
    return rows[0] ? mapIdea(rows[0]) : null;
  });

/** Rewords a live idea the user owns. Returns null when the user owns no such idea. */
export const updateWritingIdeaForUser = async ({ userId, ideaId, content }, db = pool) => {
  const { rows } = await db.query(
    `UPDATE writing_ideas
     SET content = $3, updated_at = NOW()
     WHERE id = $2 AND user_id = $1 AND ${LIVE}
     RETURNING ${COLUMNS}`,
    [userId, ideaId, content],
  );
  return rows[0] ? mapIdea(rows[0]) : null;
};

/**
 * Removes a live idea for good (it was written up as a Journal Entry), so it
 * cannot be restored. Returns the deleted id, or null when there is no such idea.
 */
export const deleteWritingIdeaForUser = async ({ userId, ideaId }, db = pool) => {
  const { rows } = await db.query(
    `DELETE FROM writing_ideas
     WHERE id = $2 AND user_id = $1 AND ${LIVE}
     RETURNING id`,
    [userId, ideaId],
  );
  return rows[0]?.id ?? null;
};

/**
 * Marks a live idea deleted, so it can be restored for a short undo window, and
 * purges the user's older deletes. Returns the id, or null when the user owns
 * no such live idea.
 */
export const softDeleteWritingIdeaForUser = async ({ userId, ideaId }, db = pool) => {
  await purgeExpiredDeletes(userId, db);
  const { rows } = await db.query(
    `UPDATE writing_ideas
     SET deleted_at = NOW()
     WHERE id = $2 AND user_id = $1 AND ${LIVE}
     RETURNING id`,
    [userId, ideaId],
  );
  return rows[0]?.id ?? null;
};

/**
 * Undo of a delete: brings back an idea this user deleted within the
 * undo window, unchanged and in its old position. Still capped at `limit`.
 * Any other id (live, unknown, someone else's, expired) is 'not_restorable'.
 * @returns {Promise<{ status: 'restored', idea: object }
 *   | { status: 'not_restorable' | 'cap_reached' }>}
 */
export const restoreWritingIdeaForUser = async ({ userId, ideaId, limit }, db = pool) =>
  withUserLock(userId, db, async (client) => {
    const restored = await client.query(
      `UPDATE writing_ideas
       SET deleted_at = NULL
       WHERE id = $2 AND user_id = $1
         AND deleted_at >= NOW() - make_interval(secs => $3)
         AND (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1 AND ${LIVE}) < $4
       RETURNING ${COLUMNS}`,
      [userId, ideaId, UNDO_SECONDS, limit],
    );
    if (restored.rows[0]) return { status: 'restored', idea: mapIdea(restored.rows[0]) };

    const restorable = await client.query(
      `SELECT id FROM writing_ideas
       WHERE id = $2 AND user_id = $1
         AND deleted_at >= NOW() - make_interval(secs => $3)`,
      [userId, ideaId, UNDO_SECONDS],
    );
    return { status: restorable.rows[0] ? 'cap_reached' : 'not_restorable' };
  });
