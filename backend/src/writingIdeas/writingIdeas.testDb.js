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

export const RESTORE_SQL = squash(`
  INSERT INTO writing_ideas (id, user_id, content, created_at, updated_at)
  SELECT $2, $1, $3, $4, $5
  WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $6
  ON CONFLICT (id) DO NOTHING
  RETURNING ${COLUMNS}
`);

export const OWNED_BY_ID_SQL = squash(`
  SELECT ${COLUMNS}, user_id = $1 AS owned FROM writing_ideas
  WHERE id = $2
`);

export const UPDATE_SQL = squash(`
  UPDATE writing_ideas
  SET content = $3, updated_at = NOW()
  WHERE id = $2 AND user_id = $1
  RETURNING ${COLUMNS}
`);

// The journal entry insert, for writing up an idea (POST /me/journal-entries).
export const ENTRY_INSERT_SQL = squash(`
  INSERT INTO journal_entries (user_id, content, topics)
  VALUES ($1, $2, $3)
  RETURNING id, content, topics, created_at
`);

/**
 * @param {{ clock?: () => Date, fail?: boolean, failEntryInsert?: boolean }} [options]
 *   `clock` stamps created_at/updated_at (defaults to a clock that moves one
 *   second per insert, so ordering is deterministic). `fail` makes every query
 *   throw, like a lost connection. `failEntryInsert` makes the journal entry
 *   insert throw, like a constraint violation. BEGIN/COMMIT/ROLLBACK snapshot
 *   and restore both tables, so work done before a failure is undone.
 */
export const memoryWritingIdeasDb = ({ clock, fail = false, failEntryInsert = false } = {}) => {
  let tick = Date.parse('2026-12-01T09:00:00.000Z');
  const now = clock ?? (() => new Date((tick += 1000)));
  let rows = [];
  let entries = [];
  let snapshot = null;
  const clone = (row) => structuredClone(row);

  const query = async (sql, params = []) => {
    if (fail) throw new Error('connection refused: secret-host:5432');
    const text = squash(sql);

    if (text === 'BEGIN') {
      snapshot = clone({ rows, entries });
      return { rows: [] };
    }
    if (text === 'COMMIT') {
      snapshot = null;
      return { rows: [] };
    }
    if (text === 'ROLLBACK') {
      if (snapshot) ({ rows, entries } = snapshot);
      snapshot = null;
      return { rows: [] };
    }

    if (text === ENTRY_INSERT_SQL) {
      if (failEntryInsert) throw pgError('23514', 'violates check constraint journal_entries_content');
      const [userId, content, topics] = params;
      const entry = {
        id: crypto.randomUUID(),
        user_id: userId,
        content,
        topics,
        created_at: now(),
      };
      entries.push(entry);
      return { rows: [clone(entry)] };
    }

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

    if (text === RESTORE_SQL) {
      const [userId, ideaId, content, createdAt, updatedAt, limit] = params;
      assertUuid(ideaId);
      const owned = rows.filter((row) => row.user_id === userId).length;
      if (owned >= limit) return { rows: [] };
      if (rows.some((row) => row.id === ideaId)) return { rows: [] };
      checkContent(content);
      const row = {
        id: ideaId,
        user_id: userId,
        content,
        created_at: new Date(createdAt),
        updated_at: new Date(updatedAt),
      };
      rows.push(row);
      return { rows: [clone(row)] };
    }

    if (text === OWNED_BY_ID_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId);
      if (!row) return { rows: [] };
      const { user_id: owner, ...columns } = clone(row);
      return { rows: [{ ...columns, owned: owner === userId }] };
    }

    if (text === UPDATE_SQL) {
      const [userId, ideaId, content] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId && r.user_id === userId);
      if (!row) return { rows: [] };
      checkContent(content);
      row.content = content;
      row.updated_at = now();
      return { rows: [clone(row)] };
    }

    throw new Error(`memoryWritingIdeasDb: unexpected query: ${text}`);
  };

  return { query };
};
