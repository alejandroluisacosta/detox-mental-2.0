import pool from '../db/db.js';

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

/** Insert unless the user already has `limit` ideas. Returns null at the cap. */
export const createWritingIdea = async ({ userId, content, limit }, db = pool) => {
  const { rows } = await db.query(
    `INSERT INTO writing_ideas (user_id, content)
     SELECT $1, $2
     WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $3
     RETURNING ${COLUMNS}`,
    [userId, content, limit],
  );
  return rows[0] ? mapIdea(rows[0]) : null;
};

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

/** Returns the deleted id, or null when the user owns no such idea. */
export const deleteWritingIdeaForUser = async ({ userId, ideaId }, db = pool) => {
  const { rows } = await db.query(
    `DELETE FROM writing_ideas
     WHERE id = $2 AND user_id = $1
     RETURNING id`,
    [userId, ideaId],
  );
  return rows[0]?.id ?? null;
};

/**
 * Put a deleted idea back with its original id and timestamps, so it sorts
 * where it was. Still capped at `limit`. Never touches another user's row:
 * an id that belongs to someone else reads as not found.
 * @returns {Promise<{ status: 'restored' | 'present', idea: object }
 *   | { status: 'not_found' | 'full' }>}
 */
export const restoreWritingIdeaForUser = async (
  { userId, ideaId, content, createdAt, updatedAt, limit },
  db = pool,
) => {
  const inserted = await db.query(
    `INSERT INTO writing_ideas (id, user_id, content, created_at, updated_at)
     SELECT $2, $1, $3, $4, $5
     WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $6
     ON CONFLICT (id) DO NOTHING
     RETURNING ${COLUMNS}`,
    [userId, ideaId, content, createdAt, updatedAt, limit],
  );
  if (inserted.rows[0]) return { status: 'restored', idea: mapIdea(inserted.rows[0]) };

  const existing = await db.query(
    `SELECT ${COLUMNS}, user_id = $1 AS owned FROM writing_ideas
     WHERE id = $2`,
    [userId, ideaId],
  );
  const row = existing.rows[0];
  if (row?.owned) return { status: 'present', idea: mapIdea(row) };
  if (row) return { status: 'not_found' };
  return { status: 'full' };
};
