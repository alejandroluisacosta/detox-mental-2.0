import crypto from 'node:crypto';

/**
 * In-memory stand-in for the writing_ideas table. It answers only the exact
 * query shapes the service sends and enforces what Postgres enforces for them:
 * user_id scoping, newest-first ordering, the per-user cap inside the
 * conditional INSERT, the content CHECK constraint and UUID syntax. Any other
 * SQL throws, so dropping a filter or changing a query fails the tests.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pgError = (code, message) => Object.assign(new Error(message), { code });

const assertUuid = (value) => {
  if (!UUID_RE.test(String(value))) {
    throw pgError('22P02', `invalid input syntax for type uuid: "${value}"`);
  }
};

// CHECK (LENGTH(TRIM(content)) > 0 AND LENGTH(content) <= 280); LENGTH counts characters.
const checkContent = (content) => {
  if (typeof content !== 'string') throw pgError('23502', 'null value in column "content"');
  if (content.trim().length === 0 || Array.from(content).length > 280) {
    throw pgError('23514', 'violates check constraint writing_ideas_content_length');
  }
};

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

const COLUMNS = 'id, content, created_at, updated_at';

export const LIST_SQL = squash(`
  SELECT ${COLUMNS} FROM writing_ideas
  WHERE user_id = $1
  ORDER BY created_at DESC, id DESC
`);

export const CREATE_SQL = squash(`
  INSERT INTO writing_ideas (user_id, content)
  SELECT $1, $2
  WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $3
  RETURNING ${COLUMNS}
`);

export const DELETE_SQL = squash(`
  DELETE FROM writing_ideas
  WHERE id = $2 AND user_id = $1
  RETURNING id
`);

/**
 * @param {{ clock?: () => Date, fail?: boolean }} [options]
 *   `clock` stamps created_at/updated_at (defaults to a clock that moves one
 *   second per insert, so ordering is deterministic). `fail` makes every query
 *   throw, like a lost connection.
 */
export const memoryWritingIdeasDb = ({ clock, fail = false } = {}) => {
  let tick = Date.parse('2026-12-01T09:00:00.000Z');
  const now = clock ?? (() => new Date((tick += 1000)));
  let rows = [];
  const clone = (row) => structuredClone(row);

  const query = async (sql, params = []) => {
    if (fail) throw new Error('connection refused: secret-host:5432');
    const text = squash(sql);

    if (text === LIST_SQL) {
      const [userId] = params;
      return {
        rows: rows
          .filter((row) => row.user_id === userId)
          .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1))
          .map(clone),
      };
    }

    if (text === CREATE_SQL) {
      const [userId, content, limit] = params;
      const owned = rows.filter((row) => row.user_id === userId).length;
      if (owned >= limit) return { rows: [] };
      checkContent(content);
      const stamp = now();
      const row = {
        id: crypto.randomUUID(),
        user_id: userId,
        content,
        created_at: stamp,
        updated_at: stamp,
      };
      rows.push(row);
      return { rows: [clone(row)] };
    }

    if (text === DELETE_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId && r.user_id === userId);
      if (!row) return { rows: [] };
      rows = rows.filter((r) => r !== row);
      return { rows: [{ id: row.id }] };
    }

    throw new Error(`memoryWritingIdeasDb: unexpected query: ${text}`);
  };

  return { query };
};
