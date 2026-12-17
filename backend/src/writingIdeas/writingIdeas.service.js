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
