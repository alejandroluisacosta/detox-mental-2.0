import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';

const mapRow = (row) => ({
  id: row.id,
  content: row.content,
  topics: row.topics ?? [],
  createdAt: row.created_at,
});

// A Source is stored as { kind, title, author, episode }: a podcast's show lives in `title`.
const mapSource = ({ kind, title, author, episode }) =>
  kind === 'podcast'
    ? { kind, show: title ?? null, episode: episode ?? null }
    : { kind, title: title ?? null, author: author ?? null };

const mapJoinedRow = (row) => ({
  ...mapRow(row),
  source: row.source_kind
    ? mapSource({
        kind: row.source_kind,
        title: row.source_title,
        author: row.source_author,
        episode: row.source_episode,
      })
    : null,
});

const JOINED_SELECT = `SELECT e.id, e.content, e.topics, e.created_at,
         s.kind AS source_kind, s.title AS source_title,
         s.author AS source_author, s.episode AS source_episode
  FROM journal_entries e
  LEFT JOIN journal_entry_sources s ON s.entry_id = e.id`;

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
 * Saves an entry. With `source` ({ kind, title, author, episode }) the entry and
 * its Source are inserted in one transaction.
 */
export const createJournalEntry = async (
  userId,
  content,
  topics = [],
  db = pool,
  source = null,
) => {
  if (!source) {
    return { ...(await insertEntry(db, userId, content, topics)), source: null };
  }

  return withTransaction(db, async (client) => {
    const entry = await insertEntry(client, userId, content, topics);
    await client.query(
      `INSERT INTO journal_entry_sources (entry_id, kind, title, author, episode)
       VALUES ($1, $2, $3, $4, $5)`,
      [entry.id, source.kind, source.title ?? null, source.author ?? null, source.episode ?? null],
    );
    return { ...entry, source: mapSource(source) };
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
    `SELECT id, content, topics, created_at
     FROM journal_entries
     WHERE user_id = $1 AND created_at >= $2 AND created_at < $3
     ORDER BY created_at ASC`,
    [userId, start, end],
  );
  return rows.map(mapRow);
};

export const deleteJournalEntryForUser = async (userId, entryId, db = pool) => {
  const { rows } = await db.query(
    `DELETE FROM journal_entries
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [entryId, userId],
  );
  return rows[0]?.id ?? null;
};

export const updateJournalEntryTopicsForUser = async (userId, entryId, topics, db = pool) => {
  const { rows } = await db.query(
    `UPDATE journal_entries
     SET topics = $3
     WHERE id = $1 AND user_id = $2
     RETURNING id, content, topics, created_at`,
    [entryId, userId, topics],
  );
  if (!rows[0]) return null;
  const { rows: sources } = await db.query(
    `SELECT kind, title, author, episode
     FROM journal_entry_sources
     WHERE entry_id = $1`,
    [entryId],
  );
  return { ...mapRow(rows[0]), source: sources[0] ? mapSource(sources[0]) : null };
};
