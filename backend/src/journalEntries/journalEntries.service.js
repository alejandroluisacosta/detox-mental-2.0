import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';
import { deleteWritingIdeaForUser } from '../writingIdeas/writingIdeas.service.js';

const mapRow = (row) => ({
  id: row.id,
  content: row.content,
  topics: row.topics ?? [],
  createdAt: row.created_at,
});

// `columns` maps each field to its column: a podcast's show is stored in `title`.
// The episode belongs to one entry, not to the show, so it is not a saved field.
export const SOURCE_KINDS = {
  book: { topic: 'books', columns: { title: 'title', author: 'author' }, savedFields: ['title', 'author'] },
  podcast: { topic: 'podcasts', columns: { show: 'title', episode: 'episode' }, savedFields: ['show'] },
};

const sourceToColumns = ({ kind, ...fields }) => {
  const columns = { kind, title: null, author: null, episode: null };
  for (const [field, column] of Object.entries(SOURCE_KINDS[kind].columns)) {
    columns[column] = fields[field] ?? null;
  }
  return columns;
};

const columnsToSource = (columns) => {
  const source = { kind: columns.kind };
  for (const [field, column] of Object.entries(SOURCE_KINDS[columns.kind].columns)) {
    source[field] = columns[column] ?? null;
  }
  return source;
};

export const mapJoinedRow = (row) => ({
  ...mapRow(row),
  source: row.source_kind
    ? columnsToSource({
        kind: row.source_kind,
        title: row.source_title,
        author: row.source_author,
        episode: row.source_episode,
      })
    : null,
  thread: row.thread_id
    ? { id: row.thread_id, name: row.thread_name, step: row.thread_step }
    : null,
});

// A Step's number is its rank by (created_at, id) among its thread's entries.
// Every query that orders Steps must use the same order.
export const JOINED_SELECT = `SELECT e.id, e.content, e.topics, e.created_at,
         s.kind AS source_kind, s.title AS source_title,
         s.author AS source_author, s.episode AS source_episode,
         t.id AS thread_id, t.name AS thread_name,
         (SELECT COUNT(*)::int FROM journal_entries p
          WHERE p.thread_id = e.thread_id
            AND (p.created_at, p.id) <= (e.created_at, e.id)) AS thread_step
  FROM journal_entries e
  LEFT JOIN journal_entry_sources s ON s.entry_id = e.id
  LEFT JOIN journal_threads t ON t.id = e.thread_id`;

const insertEntry = async (client, userId, content, topics) => {
  const { rows } = await client.query(
    `INSERT INTO journal_entries (user_id, content, topics)
     VALUES ($1, $2, $3)
     RETURNING id, content, topics, created_at`,
    [userId, content, topics],
  );
  return mapRow(rows[0]);
};

/**
 * Saves an entry, its Source and the delete of the Writing Idea it was written
 * from, all or nothing. An idea the user does not own is left alone.
 */
export const createJournalEntry = async (
  userId,
  content,
  topics = [],
  db = pool,
  { source = null, writingIdeaId = null } = {},
) => {
  if (!source && !writingIdeaId) {
    return { ...(await insertEntry(db, userId, content, topics)), source: null, thread: null };
  }

  return withTransaction(db, async (client) => {
    const entry = await insertEntry(client, userId, content, topics);
    if (writingIdeaId) await deleteWritingIdeaForUser({ userId, ideaId: writingIdeaId }, client);
    if (!source) return { ...entry, source: null, thread: null };

    const columns = sourceToColumns(source);
    await client.query(
      `INSERT INTO journal_entry_sources (entry_id, kind, title, author, episode)
       VALUES ($1, $2, $3, $4, $5)`,
      [entry.id, columns.kind, columns.title, columns.author, columns.episode],
    );
    return { ...entry, source: columnsToSource(columns), thread: null };
  });
};

export const listJournalEntriesForUser = async (userId, db = pool, filter = null) => {
  if (filter?.topic === 'meditations') {
    const { rows } = await db.query(
      `${JOINED_SELECT}
       WHERE e.user_id = $1 AND $2 = ANY(e.topics)
       ORDER BY e.created_at DESC`,
      [userId, 'meditations'],
    );
    return rows.map(mapJoinedRow);
  }

  const { rows } = await db.query(
    `${JOINED_SELECT}
     WHERE e.user_id = $1
     ORDER BY e.created_at DESC`,
    [userId],
  );
  return rows.map(mapJoinedRow);
};

/** The user's entries created in `[start, end)`, oldest first. */
export const listJournalEntriesInWindowForUser = async (userId, start, end, db = pool) => {
  const { rows } = await db.query(
    `${JOINED_SELECT}
     WHERE e.user_id = $1 AND e.created_at >= $2 AND e.created_at < $3
     ORDER BY e.created_at ASC`,
    [userId, start, end],
  );
  return rows.map(mapJoinedRow);
};

export const deleteJournalEntryForUser = async (userId, entryId, db = pool) =>
  withTransaction(db, async (client) => {
    // Lock the thread before its entry, as retagging and topic changes do; the
    // reverse order can deadlock.
    await client.query(
      `SELECT t.id FROM journal_threads t
       JOIN journal_entries e ON e.thread_id = t.id
       WHERE e.id = $1 AND e.user_id = $2
       FOR UPDATE OF t`,
      [entryId, userId],
    );
    const { rows } = await client.query(
      `DELETE FROM journal_entries
       WHERE id = $1 AND user_id = $2
       RETURNING id, thread_id`,
      [entryId, userId],
    );
    const deleted = rows[0];
    if (!deleted) return null;
    if (deleted.thread_id) {
      await client.query(
        `DELETE FROM journal_threads t
         WHERE t.id = $1
           AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.thread_id = t.id)`,
        [deleted.thread_id],
      );
    }
    return deleted.id;
  });

export const foldText = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** One per title (or show), newest first; the most recent spelling and author win. */
export const listSavedSourcesForUser = async (userId, kind, db = pool) => {
  const { rows } = await db.query(
    `SELECT s.kind, s.title, s.author, s.episode
     FROM journal_entry_sources s
     JOIN journal_entries e ON e.id = s.entry_id
     WHERE e.user_id = $1 AND s.kind = $2 AND s.title IS NOT NULL
     ORDER BY e.created_at DESC`,
    [userId, kind],
  );

  const byTitle = new Map();
  for (const row of rows) {
    const key = foldText(row.title);
    if (byTitle.has(key)) continue;
    const source = columnsToSource(row);
    byTitle.set(
      key,
      Object.fromEntries(['kind', ...SOURCE_KINDS[kind].savedFields].map((field) => [field, source[field]])),
    );
  }
  return [...byTitle.values()];
};

/**
 * Returns `{ entry }`, or `{ error: 'entryNotFound' | 'stepTopicsLocked' }`:
 * a Step's Topics change only through its thread.
 */
export const updateJournalEntryTopicsForUser = async (userId, entryId, topics, db = pool) =>
  withTransaction(db, async (client) => {
    const { rows } = await client.query(
      `UPDATE journal_entries
       SET topics = $3
       WHERE id = $1 AND user_id = $2 AND thread_id IS NULL
       RETURNING id, content, topics, created_at`,
      [entryId, userId, topics],
    );
    if (!rows[0]) {
      const { rows: existing } = await client.query(
        `SELECT thread_id FROM journal_entries WHERE id = $1 AND user_id = $2`,
        [entryId, userId],
      );
      return { error: existing[0] ? 'stepTopicsLocked' : 'entryNotFound' };
    }
    const entry = { ...mapRow(rows[0]), thread: null };

    const { rows: sources } = await client.query(
      `SELECT kind, title, author, episode
       FROM journal_entry_sources
       WHERE entry_id = $1`,
      [entryId],
    );
    const source = sources[0];
    if (source && !topics.includes(SOURCE_KINDS[source.kind].topic)) {
      await client.query(`DELETE FROM journal_entry_sources WHERE entry_id = $1`, [entryId]);
      return { entry: { ...entry, source: null } };
    }
    return { entry: { ...entry, source: source ? columnsToSource(source) : null } };
  });
