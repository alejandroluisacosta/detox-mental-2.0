import crypto from 'node:crypto';

/**
 * In-memory stand-in for the writing_ideas table. It answers only the exact
 * query shapes the service sends and enforces what Postgres enforces for them:
 * user_id scoping, newest-first ordering, the per-user cap inside the
 * conditional INSERT, the content CHECK constraint and UUID syntax. Soft-deleted
 * rows (deleted_at set) are hidden from every query that filters on
 * deleted_at IS NULL, and the undo window is measured against `clock`. Any other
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

const LIVE = 'deleted_at IS NULL';

export const LIST_SQL = squash(`
  SELECT ${COLUMNS} FROM writing_ideas
  WHERE user_id = $1 AND ${LIVE}
  ORDER BY created_at DESC, id DESC
`);

export const CREATE_SQL = squash(`
  INSERT INTO writing_ideas (user_id, content)
  SELECT $1, $2
  WHERE (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1 AND ${LIVE}) < $3
  RETURNING ${COLUMNS}
`);

// Hard delete of a live idea (written up as a Journal Entry).
export const DELETE_SQL = squash(`
  DELETE FROM writing_ideas
  WHERE id = $2 AND user_id = $1 AND ${LIVE}
  RETURNING id
`);

export const SOFT_DELETE_SQL = squash(`
  UPDATE writing_ideas
  SET deleted_at = NOW()
  WHERE id = $2 AND user_id = $1 AND ${LIVE}
  RETURNING id
`);

export const PURGE_SQL = squash(`
  DELETE FROM writing_ideas
  WHERE user_id = $1 AND deleted_at < NOW() - make_interval(secs => $2)
`);

export const RESTORE_SQL = squash(`
  UPDATE writing_ideas
  SET deleted_at = NULL
  WHERE id = $2 AND user_id = $1
    AND deleted_at >= NOW() - make_interval(secs => $3)
    AND (SELECT COUNT(*) FROM writing_ideas WHERE user_id = $1 AND ${LIVE}) < $4
  RETURNING ${COLUMNS}
`);

export const RESTORABLE_SQL = squash(`
  SELECT id FROM writing_ideas
  WHERE id = $2 AND user_id = $1
    AND deleted_at >= NOW() - make_interval(secs => $3)
`);

// Serialises capped writes per user for the rest of the transaction.
export const LOCK_SQL = squash(`
  SELECT pg_advisory_xact_lock(hashtext('writing_ideas'), hashtext($1))
`);

export const UPDATE_SQL = squash(`
  UPDATE writing_ideas
  SET content = $3, updated_at = NOW()
  WHERE id = $2 AND user_id = $1 AND ${LIVE}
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
  const isLive = (row) => row.deleted_at === null;
  const owns = (userId) => (row) => row.user_id === userId;
  const liveCount = (userId) => rows.filter((row) => row.user_id === userId && isLive(row)).length;
  // deleted_at >= NOW() - make_interval(secs => $n); a NULL deleted_at never matches.
  const deletedSince = (row, seconds, at) =>
    row.deleted_at !== null && row.deleted_at.getTime() >= at.getTime() - seconds * 1000;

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
          .filter((row) => row.user_id === userId && isLive(row))
          .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1))
          .map(columns),
      };
    }

    if (text === CREATE_SQL) {
      const [userId, content, limit] = params;
      requireLock(userId);
      if (liveCount(userId) >= limit) return { rows: [] };
      checkContent(content);
      const stamp = now();
      const row = {
        id: crypto.randomUUID(),
        user_id: userId,
        content,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      rows.push(row);
      return { rows: [columns(row)] };
    }

    if (text === DELETE_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId && owns(userId)(r) && isLive(r));
      if (!row) return { rows: [] };
      rows = rows.filter((r) => r !== row);
      return { rows: [{ id: row.id }] };
    }

    if (text === SOFT_DELETE_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId && owns(userId)(r) && isLive(r));
      if (!row) return { rows: [] };
      row.deleted_at = now();
      return { rows: [{ id: row.id }] };
    }

    if (text === PURGE_SQL) {
      const [userId, seconds] = params;
      const at = now();
      const expired = (r) => owns(userId)(r) && !isLive(r) && !deletedSince(r, seconds, at);
      const before = rows.length;
      rows = rows.filter((r) => !expired(r));
      return { rows: [], rowCount: before - rows.length };
    }

    if (text === RESTORE_SQL) {
      const [userId, ideaId, seconds, limit] = params;
      requireLock(userId);
      assertUuid(ideaId);
      const at = now();
      const row = rows.find((r) => r.id === ideaId && owns(userId)(r) && deletedSince(r, seconds, at));
      if (!row || liveCount(userId) >= limit) return { rows: [] };
      row.deleted_at = null;
      return { rows: [columns(row)] };
    }

    if (text === RESTORABLE_SQL) {
      const [userId, ideaId, seconds] = params;
      assertUuid(ideaId);
      const at = now();
      const row = rows.find((r) => r.id === ideaId && owns(userId)(r) && deletedSince(r, seconds, at));
      return { rows: row ? [{ id: row.id }] : [] };
    }

    if (text === UPDATE_SQL) {
      const [userId, ideaId, content] = params;
      assertUuid(ideaId);
      const row = rows.find((r) => r.id === ideaId && owns(userId)(r) && isLive(r));
      if (!row) return { rows: [] };
      checkContent(content);
      row.content = content;
      row.updated_at = now();
      return { rows: [columns(row)] };
    }

    throw new Error(`memoryWritingIdeasDb: unexpected query: ${text}`);
  };

  // Every stored row id, deleted or not: lets tests check that a purge really
  // removed the content, which no endpoint can show.
  const storedIds = () => rows.map((row) => row.id);

  return { query, storedIds };
};
