import pool from '../db/db.js';
import { withTransaction } from '../db/withTransaction.js';
import { deleteWritingIdeaForUser } from '../writingIdeas/writingIdeas.service.js';
import {
  foldText,
  JOINED_SELECT,
  SOURCE_KINDS,
  mapJoinedRow,
} from '../journalEntries/journalEntries.service.js';

const THREAD_COLUMNS = 'id, name, topics, created_at, latest_activity_at';

const mapThread = (row, steps) => ({
  id: row.id,
  name: row.name,
  topics: row.topics ?? [],
  createdAt: row.created_at,
  latestActivityAt: row.latest_activity_at,
  stepCount: steps.length,
  steps,
});

/** The thread's Steps, oldest first, each shaped like a journal-entry response. */
export const listThreadSteps = async (client, userId, threadId) => {
  const { rows } = await client.query(
    `${JOINED_SELECT}
     WHERE e.user_id = $1 AND e.thread_id = $2
     ORDER BY e.created_at ASC, e.id ASC`,
    [userId, threadId],
  );
  return rows.map(mapJoinedRow);
};

/**
 * Starts a thread from one of the user's entries, which becomes Step 1.
 * Returns `{ thread }` or `{ error: 'entryNotFound' | 'entryInThread' }`.
 */
export const startJournalThreadForUser = async (userId, entryId, name, db = pool) =>
  withTransaction(db, async (client) => {
    // Waits for a Custom Topic being renamed or deleted, which would otherwise
    // miss this thread and leave the old name on it.
    await client.query(
      `SELECT id FROM journal_custom_topics
       WHERE user_id = $1
       FOR SHARE`,
      [userId],
    );
    const { rows: entries } = await client.query(
      `SELECT topics, thread_id FROM journal_entries
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [entryId, userId],
    );
    const entry = entries[0];
    if (!entry) return { error: 'entryNotFound', rollback: true };
    if (entry.thread_id) return { error: 'entryInThread', rollback: true };

    const { rows: threads } = await client.query(
      `INSERT INTO journal_threads (user_id, name, topics)
       VALUES ($1, $2, $3)
       RETURNING ${THREAD_COLUMNS}`,
      [userId, name, entry.topics],
    );
    const thread = threads[0];
    await client.query(
      `UPDATE journal_entries SET thread_id = $1
       WHERE id = $2 AND user_id = $3`,
      [thread.id, entryId, userId],
    );
    return { thread: mapThread(thread, await listThreadSteps(client, userId, thread.id)) };
  });

/**
 * Adds a new entry as the thread's newest Step, tagged with the thread's Topics,
 * and deletes the Writing Idea it was written from, if the user owns it.
 * Returns `{ entry }` or `{ error: 'threadNotFound' }`.
 */
export const addThreadStepForUser = async (
  userId,
  threadId,
  { content, writingIdeaId = null },
  db = pool,
) =>
  withTransaction(db, async (client) => {
    const { rows: threads } = await client.query(
      `SELECT topics FROM journal_threads
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [threadId, userId],
    );
    const thread = threads[0];
    if (!thread) return { error: 'threadNotFound', rollback: true };

    const { rows: inserted } = await client.query(
      `INSERT INTO journal_entries (user_id, content, topics, thread_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [userId, content, thread.topics, threadId],
    );
    if (writingIdeaId) await deleteWritingIdeaForUser({ userId, ideaId: writingIdeaId }, client);
    await client.query(
      `UPDATE journal_threads SET latest_activity_at = $2
       WHERE id = $1`,
      [threadId, inserted[0].created_at],
    );
    const { rows } = await client.query(
      `${JOINED_SELECT}
       WHERE e.user_id = $1 AND e.id = $2`,
      [userId, inserted[0].id],
    );
    return { entry: mapJoinedRow(rows[0]) };
  });

const matchesSearch = (thread, term) =>
  [thread.name, ...thread.steps.map((step) => step.content)].some((text) =>
    foldText(text).includes(term),
  );

/**
 * The user's threads, most recently active first, each with its Steps oldest first.
 * A non-blank `search` keeps those whose name or any Step's text contains it.
 */
export const listJournalThreadsForUser = async (userId, search = '', db = pool) => {
  const { rows: threads } = await db.query(
    `SELECT ${THREAD_COLUMNS} FROM journal_threads
     WHERE user_id = $1
     ORDER BY latest_activity_at DESC, id DESC`,
    [userId],
  );
  if (threads.length === 0) return [];

  const { rows: stepRows } = await db.query(
    `${JOINED_SELECT}
     WHERE e.user_id = $1 AND e.thread_id IS NOT NULL
     ORDER BY e.created_at ASC, e.id ASC`,
    [userId],
  );
  const stepsByThread = new Map(threads.map((t) => [t.id, []]));
  for (const row of stepRows) stepsByThread.get(row.thread_id)?.push(mapJoinedRow(row));
  const listed = threads.map((t) => mapThread(t, stepsByThread.get(t.id)));
  const term = foldText(search.trim());
  return term ? listed.filter((thread) => matchesSearch(thread, term)) : listed;
};

const retagThread = async (client, userId, threadId, topics) => {
  const { rows } = await client.query(
    `UPDATE journal_threads SET topics = $3
     WHERE id = $1 AND user_id = $2
     RETURNING ${THREAD_COLUMNS}`,
    [threadId, userId, topics],
  );
  await client.query(
    `UPDATE journal_entries SET topics = $3
     WHERE thread_id = $1 AND user_id = $2`,
    [threadId, userId, topics],
  );
  const orphanedKinds = Object.keys(SOURCE_KINDS).filter(
    (kind) => !topics.includes(SOURCE_KINDS[kind].topic),
  );
  await client.query(
    `DELETE FROM journal_entry_sources s
     USING journal_entries e
     WHERE s.entry_id = e.id AND e.thread_id = $1 AND e.user_id = $2 AND s.kind = ANY($3)`,
    [threadId, userId, orphanedKinds],
  );
  return rows[0];
};

/**
 * Applies `changes` to the user's thread, all or nothing. New Topics reach every
 * Step, and a Step loses a Source whose Topic is gone.
 * Returns `{ thread }` or `{ error: 'threadNotFound' }`.
 */
export const updateJournalThreadForUser = async (userId, threadId, changes, db = pool) =>
  withTransaction(db, async (client) => {
    // Locks the thread so a Step added meanwhile cannot keep the old Topics.
    const { rows } = await client.query(
      `SELECT ${THREAD_COLUMNS} FROM journal_threads
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [threadId, userId],
    );
    let thread = rows[0];
    if (!thread) return { error: 'threadNotFound', rollback: true };

    if (changes.name !== undefined) {
      const renamed = await client.query(
        `UPDATE journal_threads SET name = $3
         WHERE id = $1 AND user_id = $2
         RETURNING ${THREAD_COLUMNS}`,
        [threadId, userId, changes.name],
      );
      thread = renamed.rows[0];
    }
    if (changes.topics !== undefined) {
      thread = await retagThread(client, userId, threadId, changes.topics);
    }
    return { thread: mapThread(thread, await listThreadSteps(client, userId, threadId)) };
  });

/** Its entries stay, as ordinary entries: the foreign key is ON DELETE SET NULL. */
export const deleteJournalThreadForUser = async (userId, threadId, db = pool) => {
  const { rowCount } = await db.query(
    `DELETE FROM journal_threads
     WHERE id = $1 AND user_id = $2`,
    [threadId, userId],
  );
  return rowCount > 0;
};
