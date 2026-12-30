import crypto from 'node:crypto';

/**
 * In-memory stand-in for the writing_ideas table. It answers only the exact
 * query shapes the service sends and enforces what Postgres enforces for them:
 * user_id scoping, newest-first ordering, the per-user cap inside the
 * conditional INSERT, the primary key across all users, the content CHECK
 * constraint and UUID syntax. Any other SQL throws, so dropping a filter or
 * changing a query fails the tests.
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
  RETURNING ${COLUMNS}
`);

// Undo of a delete.
export const RESTORE_SQL = squash(`
  INSERT INTO writing_ideas (id, user_id, content, created_at)
  SELECT $2, $1, $3, LEAST($4, NOW())
  WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1) < $5
  RETURNING ${COLUMNS}
`);

// Serialises capped writes per user for the rest of the transaction.
export const LOCK_SQL = squash(`
  SELECT pg_advisory_xact_lock(hashtext('writing_ideas'), hashtext($1))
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
 * NOW() moves one second per write, so ordering is deterministic.
 * @param {{ fail?: boolean, failEntryInsert?: boolean }} [options]
 *   `fail` makes every query throw, like a lost connection. `failEntryInsert` makes the journal entry
 *   insert throw, like a constraint violation. BEGIN/COMMIT/ROLLBACK snapshot
 *   and restore both tables, so work done before a failure is undone.
 */
export const memoryWritingIdeasDb = ({ fail = false, failEntryInsert = false } = {}) => {
  let tick = Date.parse('2026-12-01T09:00:00.000Z');
  const now = () => new Date((tick += 1000));
  let rows = [];
  let entries = [];
  let snapshot = null;
  // Users whose advisory lock the open transaction holds. Postgres would let a
  // capped write run without it; the fake refuses, because two such writes
  // racing past the COUNT(*) is exactly the bug a sequential fake cannot show.
  let lockedUsers = new Set();
  const requireLock = (userId) => {
    if (!lockedUsers.has(userId)) {
      throw new Error('memoryWritingIdeasDb: capped write without the per-user lock');
    }
  };
  const clone = (row) => structuredClone(row);
  const columns = ({ id, content, created_at, updated_at }) =>
    clone({ id, content, created_at, updated_at });
  const ownedBy = (userId, ideaId) =>
    rows.find((row) => row.id === ideaId && row.user_id === userId);
  const countFor = (userId) => rows.filter((row) => row.user_id === userId).length;

  const query = async (sql, params = []) => {
    if (fail) throw new Error('connection refused: secret-host:5432');
    const text = squash(sql);

    if (text === 'BEGIN') {
      snapshot = clone({ rows, entries });
      lockedUsers = new Set();
      return { rows: [] };
    }
    if (text === 'COMMIT') {
      snapshot = null;
      lockedUsers = new Set();
      return { rows: [] };
    }
    if (text === 'ROLLBACK') {
      if (snapshot) ({ rows, entries } = snapshot);
      snapshot = null;
      lockedUsers = new Set();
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

    if (text === LOCK_SQL) {
      // Outside a transaction the lock is released as soon as the statement ends.
      if (snapshot) lockedUsers.add(params[0]);
      return { rows: [{ pg_advisory_xact_lock: '' }] };
    }

    if (text === LIST_SQL) {
      const [userId] = params;
      return {
        rows: rows
          .filter((row) => row.user_id === userId)
          .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1))
          .map(columns),
      };
    }

    if (text === CREATE_SQL) {
      const [userId, content, limit] = params;
      requireLock(userId);
      if (countFor(userId) >= limit) return { rows: [] };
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
      return { rows: [columns(row)] };
    }

    if (text === DELETE_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const row = ownedBy(userId, ideaId);
      if (!row) return { rows: [] };
      rows = rows.filter((r) => r !== row);
      return { rows: [columns(row)] };
    }

    if (text === RESTORE_SQL) {
      const [userId, ideaId, content, createdAt, limit] = params;
      requireLock(userId);
      assertUuid(ideaId);
      if (countFor(userId) >= limit) return { rows: [] };
      checkContent(content);
      if (rows.some((row) => row.id === ideaId)) {
        throw pgError('23505', 'duplicate key value violates unique constraint "writing_ideas_pkey"');
      }
      const stamp = now();
      const row = {
        id: ideaId,
        user_id: userId,
        content,
        created_at: new Date(Math.min(createdAt.getTime(), stamp.getTime())),
        updated_at: stamp,
      };
      rows.push(row);
      return { rows: [columns(row)] };
    }

    if (text === UPDATE_SQL) {
      const [userId, ideaId, content] = params;
      assertUuid(ideaId);
      const row = ownedBy(userId, ideaId);
      if (!row) return { rows: [] };
      checkContent(content);
      row.content = content;
      row.updated_at = now();
      return { rows: [columns(row)] };
    }

    throw new Error(`memoryWritingIdeasDb: unexpected query: ${text}`);
  };

  // Everything stored, whoever owns it and whether or not an endpoint shows it.
  const dump = () => JSON.stringify({ rows, entries });

  return { query, dump };
};
