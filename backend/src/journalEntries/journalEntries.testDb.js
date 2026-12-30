import crypto from 'node:crypto';
import { UUID_PATTERN } from '../journalThreads/journalThreads.controller.js';
import { DELETE_SQL as DELETE_IDEA_SQL } from '../writingIdeas/writingIdeas.testDb.js';

// Answers only the SQL the service sends; any other query throws.

const pgError = (code, message) => Object.assign(new Error(message), { code });

// The journalEntries JOINED_SELECT, as one normalized line.
const JOINED = String.raw`SELECT e\.id, e\.content, e\.topics, e\.created_at, s\.kind AS source_kind, s\.title AS source_title, s\.author AS source_author, s\.episode AS source_episode, t\.id AS thread_id, t\.name AS thread_name, \(SELECT COUNT\(\*\)::int FROM journal_entries p WHERE p\.thread_id = e\.thread_id AND \(p\.created_at, p\.id\) <= \(e\.created_at, e\.id\)\) AS thread_step FROM journal_entries e LEFT JOIN journal_entry_sources s ON s\.entry_id = e\.id LEFT JOIN journal_threads t ON t\.id = e\.thread_id`;

const assertUuid = (value) => {
  if (!UUID_PATTERN.test(String(value))) throw pgError('22P02', 'invalid input syntax for type uuid');
};

// Postgres orders Steps by (created_at, id); uuids compare like lowercase hex.
const threadRow = ({ id, name, topics, created_at, latest_activity_at }) =>
  structuredClone({ id, name, topics, created_at, latest_activity_at });

const customTopicRow = ({ id, name, created_at }) => structuredClone({ id, name, created_at });

const stepOrder = (a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const memoryJournalDb = ({
  customTopics = {},
  clock = () => new Date('2026-12-01T10:00:00.000Z'),
} = {}) => {
  let state = {
    entries: [],
    sources: [],
    threads: [],
    ideas: [],
    customTopics: Object.entries(customTopics).flatMap(([userId, names]) =>
      names.map((name) => ({ id: crypto.randomUUID(), user_id: userId, name, created_at: clock() })),
    ),
  };
  let snapshot = null;
  // Statements run on the pool while a client's transaction is open. Postgres
  // commits them on their own, so a ROLLBACK must not undo them.
  let outsideTransaction = [];
  let failOn = null;
  let finishTopicChange = null;
  let threadsContended = false;
  let lockedThreads = new Set();
  const statements = [];
  const clone = (value) => structuredClone(value);

  const settleTopicChange = () => {
    finishTopicChange?.(state);
    finishTopicChange = null;
  };

  // ON DELETE SET NULL: a deleted thread's entries survive as ordinary entries.
  const deleteThreads = (ids) => {
    state.threads = state.threads.filter((t) => !ids.includes(t.id));
    for (const entry of state.entries) {
      if (ids.includes(entry.thread_id)) entry.thread_id = null;
    }
  };

  const joined = (entry) => {
    const source = state.sources.find((s) => s.entry_id === entry.id);
    const thread = state.threads.find((t) => t.id === entry.thread_id);
    return {
      id: entry.id,
      content: entry.content,
      topics: entry.topics,
      created_at: entry.created_at,
      source_kind: source?.kind ?? null,
      source_title: source?.title ?? null,
      source_author: source?.author ?? null,
      source_episode: source?.episode ?? null,
      thread_id: thread?.id ?? null,
      thread_name: thread?.name ?? null,
      thread_step: thread
        ? state.entries.filter((p) => p.thread_id === thread.id && stepOrder(p, entry) <= 0).length
        : 0,
    };
  };

  const query = async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    statements.push(text);
    if (failOn && failOn.test(text)) throw new Error('simulated database failure');

    if (text === 'BEGIN') {
      snapshot = clone(state);
      lockedThreads = new Set();
      outsideTransaction = [];
      return { rows: [] };
    }
    if (text === 'COMMIT') {
      snapshot = null;
      settleTopicChange();
      return { rows: [] };
    }
    if (text === 'ROLLBACK') {
      if (snapshot) state = snapshot;
      snapshot = null;
      for (const statement of outsideTransaction) await query(...statement);
      outsideTransaction = [];
      return { rows: [] };
    }

    if (
      /^SELECT id, name, created_at FROM journal_custom_topics WHERE user_id = \$1 ORDER BY created_at ASC$/.test(
        text,
      )
    ) {
      return { rows: state.customTopics.filter((t) => t.user_id === params[0]).map(customTopicRow) };
    }

    if (
      /^SELECT id, name, created_at FROM journal_custom_topics WHERE id = \$2 AND user_id = \$1 FOR UPDATE$/.test(
        text,
      )
    ) {
      const [userId, topicId] = params;
      assertUuid(topicId);
      return {
        rows: state.customTopics
          .filter((t) => t.id === topicId && t.user_id === userId)
          .map(customTopicRow),
      };
    }

    if (
      /^UPDATE journal_custom_topics SET name = \$3 WHERE id = \$2 AND user_id = \$1 RETURNING id, name, created_at$/.test(
        text,
      )
    ) {
      const [userId, topicId, name] = params;
      const row = state.customTopics.find((t) => t.id === topicId && t.user_id === userId);
      if (!row) return { rows: [] };
      if (!name.trim() || name.length > 24) {
        throw pgError('23514', 'violates check constraint "journal_custom_topics_name_not_empty"');
      }
      const taken = state.customTopics.some(
        (t) => t !== row && t.user_id === userId && t.name.toLowerCase() === name.toLowerCase(),
      );
      if (taken) {
        throw pgError('23505', 'duplicate key value violates unique constraint "idx_journal_custom_topics_user_name"');
      }
      row.name = name;
      return { rows: [customTopicRow(row)] };
    }

    const replaceTopic =
      /^UPDATE journal_(entries|threads) SET topics = array_replace\(topics, \$2, \$3\) WHERE user_id = \$1 AND topics @> ARRAY\[\$2\]::text\[\]$/.exec(
        text,
      );
    if (replaceTopic) {
      const [userId, from, to] = params;
      const rows = state[replaceTopic[1]].filter(
        (row) => row.user_id === userId && row.topics.includes(from),
      );
      for (const row of rows) row.topics = row.topics.map((topic) => (topic === from ? to : topic));
      return { rows: [], rowCount: rows.length };
    }

    if (
      /^SELECT t\.id, t\.name, t\.created_at, \(SELECT COUNT\(\*\)::int FROM journal_entries e WHERE e\.user_id = t\.user_id AND t\.name = ANY\(e\.topics\)\) AS entry_count FROM journal_custom_topics t WHERE t\.user_id = \$1 ORDER BY t\.created_at ASC$/.test(
        text,
      )
    ) {
      return {
        rows: state.customTopics
          .filter((t) => t.user_id === params[0])
          .map((t) => ({
            ...customTopicRow(t),
            entry_count: state.entries.filter(
              (e) => e.user_id === t.user_id && e.topics.includes(t.name),
            ).length,
          })),
      };
    }

    if (
      /^DELETE FROM journal_custom_topics WHERE id = \$2 AND user_id = \$1 RETURNING name$/.test(text)
    ) {
      const [userId, topicId] = params;
      assertUuid(topicId);
      const index = state.customTopics.findIndex((t) => t.id === topicId && t.user_id === userId);
      if (index === -1) return { rows: [] };
      const [removed] = state.customTopics.splice(index, 1);
      return { rows: [{ name: removed.name }] };
    }

    const removeTopic =
      /^UPDATE journal_(entries|threads) SET topics = array_remove\(topics, \$2\) WHERE user_id = \$1 AND topics @> ARRAY\[\$2\]::text\[\]$/.exec(
        text,
      );
    if (removeTopic) {
      const [userId, name] = params;
      const rows = state[removeTopic[1]].filter(
        (row) => row.user_id === userId && row.topics.includes(name),
      );
      for (const row of rows) row.topics = row.topics.filter((topic) => topic !== name);
      return { rows: [], rowCount: rows.length };
    }

    if (
      /^INSERT INTO journal_entries \(user_id, content, topics\) VALUES \(\$1, \$2, \$3\) RETURNING id, content, topics, created_at$/.test(
        text,
      )
    ) {
      const [userId, content, topics] = params;
      const row = {
        id: crypto.randomUUID(),
        user_id: userId,
        content,
        topics,
        created_at: clock(),
      };
      state.entries.push(row);
      return { rows: [clone(row)] };
    }

    if (
      /^INSERT INTO journal_entry_sources \(entry_id, kind, title, author, episode\) VALUES \(\$1, \$2, \$3, \$4, \$5\)$/.test(
        text,
      )
    ) {
      const [entryId, kind, title, author, episode] = params;
      if (!['book', 'podcast'].includes(kind)) {
        throw pgError('23514', 'violates check constraint "journal_entry_sources_kind_valid"');
      }
      if (!state.entries.some((e) => e.id === entryId)) {
        throw pgError('23503', 'violates foreign key constraint "fk_journal_entry_sources_entry_id"');
      }
      if (state.sources.some((s) => s.entry_id === entryId)) {
        throw pgError('23505', 'duplicate key value violates unique constraint "journal_entry_sources_pkey"');
      }
      state.sources.push({ entry_id: entryId, kind, title, author, episode });
      return { rows: [] };
    }

    if (
      new RegExp(`^${JOINED} WHERE e\\.user_id = \\$1( AND \\$2 = ANY\\(e\\.topics\\))? ORDER BY e\\.created_at DESC$`).test(
        text,
      )
    ) {
      const byTopic = text.includes('ANY(e.topics)');
      return {
        rows: state.entries
          .filter((e) => e.user_id === params[0] && (!byTopic || e.topics.includes(params[1])))
          .sort((a, b) => b.created_at - a.created_at)
          .map(joined),
      };
    }

    if (
      new RegExp(`^${JOINED} WHERE e\\.user_id = \\$1 AND e\\.created_at >= \\$2 AND e\\.created_at < \\$3 ORDER BY e\\.created_at ASC$`).test(
        text,
      )
    ) {
      const [userId, start, end] = params;
      const from = new Date(start).getTime();
      const to = new Date(end).getTime();
      return {
        rows: state.entries
          .filter(
            (e) =>
              e.user_id === userId &&
              e.created_at.getTime() >= from &&
              e.created_at.getTime() < to,
          )
          .sort((a, b) => a.created_at - b.created_at)
          .map(joined),
      };
    }

    if (/^DELETE FROM journal_entries WHERE id = \$1 AND user_id = \$2 RETURNING id, thread_id$/.test(text)) {
      const [entryId, userId] = params;
      const index = state.entries.findIndex((e) => e.id === entryId && e.user_id === userId);
      if (index === -1) return { rows: [] };
      const [deleted] = state.entries.splice(index, 1);
      state.sources = state.sources.filter((s) => s.entry_id !== deleted.id);
      return { rows: [{ id: deleted.id, thread_id: deleted.thread_id ?? null }] };
    }

    if (
      /^DELETE FROM journal_threads t WHERE t\.id = \$1 AND NOT EXISTS \(SELECT 1 FROM journal_entries e WHERE e\.thread_id = t\.id\)$/.test(
        text,
      )
    ) {
      const [threadId] = params;
      if (threadsContended && !lockedThreads.has(threadId)) throw pgError('40P01', 'deadlock detected');
      const doomed = state.threads.filter(
        (t) => t.id === threadId && !state.entries.some((e) => e.thread_id === t.id),
      );
      deleteThreads(doomed.map((t) => t.id));
      return { rows: [], rowCount: doomed.length };
    }

    if (/^SELECT id FROM journal_custom_topics WHERE user_id = \$1 FOR SHARE$/.test(text)) {
      settleTopicChange();
      return { rows: state.customTopics.filter((t) => t.user_id === params[0]).map(({ id }) => ({ id })) };
    }

    if (
      /^SELECT t\.id FROM journal_threads t JOIN journal_entries e ON e\.thread_id = t\.id WHERE e\.id = \$1 AND e\.user_id = \$2 FOR UPDATE OF t$/.test(
        text,
      )
    ) {
      const [entryId, userId] = params;
      const entry = state.entries.find((e) => e.id === entryId && e.user_id === userId);
      if (!entry?.thread_id) return { rows: [] };
      lockedThreads.add(entry.thread_id);
      return { rows: [{ id: entry.thread_id }] };
    }

    if (/^SELECT thread_id FROM journal_entries WHERE id = \$1 AND user_id = \$2$/.test(text)) {
      const [entryId, userId] = params;
      return {
        rows: state.entries
          .filter((e) => e.id === entryId && e.user_id === userId)
          .map((e) => ({ thread_id: e.thread_id ?? null })),
      };
    }

    if (
      /^UPDATE journal_entries SET topics = \$3 WHERE id = \$1 AND user_id = \$2 AND thread_id IS NULL RETURNING id, content, topics, created_at$/.test(
        text,
      )
    ) {
      const [entryId, userId, topics] = params;
      const row = state.entries.find(
        (e) => e.id === entryId && e.user_id === userId && !e.thread_id,
      );
      if (!row) return { rows: [] };
      row.topics = topics;
      return { rows: [clone(row)] };
    }

    if (
      /^SELECT kind, title, author, episode FROM journal_entry_sources WHERE entry_id = \$1$/.test(text)
    ) {
      return { rows: state.sources.filter((s) => s.entry_id === params[0]).map(clone) };
    }

    if (
      /^SELECT s\.kind, s\.title, s\.author, s\.episode FROM journal_entry_sources s JOIN journal_entries e ON e\.id = s\.entry_id WHERE e\.user_id = \$1 AND s\.kind = \$2 AND s\.title IS NOT NULL ORDER BY e\.created_at DESC$/.test(
        text,
      )
    ) {
      const [userId, kind] = params;
      return {
        rows: state.entries
          .filter((e) => e.user_id === userId)
          .sort((a, b) => b.created_at - a.created_at)
          .flatMap((e) =>
            state.sources.filter((s) => s.entry_id === e.id && s.kind === kind && s.title !== null),
          )
          .map(({ kind: k, title, author, episode }) => ({ kind: k, title, author, episode })),
      };
    }

    if (/^DELETE FROM journal_entry_sources WHERE entry_id = \$1$/.test(text)) {
      state.sources = state.sources.filter((s) => s.entry_id !== params[0]);
      return { rows: [] };
    }

    if (
      /^SELECT topics, thread_id FROM journal_entries WHERE id = \$1 AND user_id = \$2 FOR UPDATE$/.test(text)
    ) {
      const [entryId, userId] = params;
      assertUuid(entryId);
      return {
        rows: state.entries
          .filter((e) => e.id === entryId && e.user_id === userId)
          .map((e) => ({ topics: clone(e.topics), thread_id: e.thread_id ?? null })),
      };
    }

    if (
      /^INSERT INTO journal_threads \(user_id, name, topics\) VALUES \(\$1, \$2, \$3\) RETURNING id, name, topics, created_at, latest_activity_at$/.test(
        text,
      )
    ) {
      const [userId, name, topics] = params;
      if (typeof name !== 'string' || !name.trim()) {
        throw pgError('23514', 'violates check constraint "journal_threads_name_not_empty"');
      }
      const now = clock();
      const row = {
        id: crypto.randomUUID(),
        user_id: userId,
        name,
        topics,
        created_at: now,
        latest_activity_at: now,
      };
      state.threads.push(row);
      return { rows: [threadRow(row)] };
    }

    if (/^UPDATE journal_entries SET thread_id = \$1 WHERE id = \$2 AND user_id = \$3$/.test(text)) {
      const [threadId, entryId, userId] = params;
      if (!state.threads.some((t) => t.id === threadId)) {
        throw pgError('23503', 'violates foreign key constraint "fk_journal_entries_thread_id"');
      }
      const rows = state.entries.filter((e) => e.id === entryId && e.user_id === userId);
      for (const row of rows) row.thread_id = threadId;
      return { rows: [], rowCount: rows.length };
    }

    if (
      new RegExp(
        `^${JOINED} WHERE e\\.user_id = \\$1 AND e\\.thread_id = \\$2 ORDER BY e\\.created_at ASC, e\\.id ASC$`,
      ).test(text)
    ) {
      const [userId, threadId] = params;
      return {
        rows: state.entries
          .filter((e) => e.user_id === userId && e.thread_id === threadId)
          .sort(stepOrder)
          .map(joined),
      };
    }

    if (/^SELECT topics FROM journal_threads WHERE id = \$1 AND user_id = \$2 FOR UPDATE$/.test(text)) {
      const [threadId, userId] = params;
      assertUuid(threadId);
      return {
        rows: state.threads
          .filter((t) => t.id === threadId && t.user_id === userId)
          .map((t) => ({ topics: clone(t.topics) })),
      };
    }

    if (
      /^INSERT INTO journal_entries \(user_id, content, topics, thread_id\) VALUES \(\$1, \$2, \$3, \$4\) RETURNING id, created_at$/.test(
        text,
      )
    ) {
      const [userId, content, topics, threadId] = params;
      if (!state.threads.some((t) => t.id === threadId)) {
        throw pgError('23503', 'violates foreign key constraint "fk_journal_entries_thread_id"');
      }
      const row = {
        id: crypto.randomUUID(),
        user_id: userId,
        content,
        topics,
        thread_id: threadId,
        created_at: clock(),
      };
      state.entries.push(row);
      return { rows: [{ id: row.id, created_at: row.created_at }] };
    }

    if (/^UPDATE journal_threads SET latest_activity_at = \$2 WHERE id = \$1$/.test(text)) {
      const [threadId, at] = params;
      const rows = state.threads.filter((t) => t.id === threadId);
      for (const row of rows) row.latest_activity_at = new Date(at);
      return { rows: [], rowCount: rows.length };
    }

    if (new RegExp(`^${JOINED} WHERE e\\.user_id = \\$1 AND e\\.id = \\$2$`).test(text)) {
      const [userId, entryId] = params;
      return {
        rows: state.entries.filter((e) => e.user_id === userId && e.id === entryId).map(joined),
      };
    }

    if (
      /^SELECT id, name, topics, created_at, latest_activity_at FROM journal_threads WHERE user_id = \$1 ORDER BY latest_activity_at DESC, id DESC$/.test(
        text,
      )
    ) {
      return {
        rows: state.threads
          .filter((t) => t.user_id === params[0])
          .sort(
            (a, b) =>
              b.latest_activity_at - a.latest_activity_at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
          )
          .map(threadRow),
      };
    }

    if (
      new RegExp(
        `^${JOINED} WHERE e\\.user_id = \\$1 AND e\\.thread_id IS NOT NULL ORDER BY e\\.created_at ASC, e\\.id ASC$`,
      ).test(text)
    ) {
      return {
        rows: state.entries
          .filter((e) => e.user_id === params[0] && e.thread_id)
          .sort(stepOrder)
          .map(joined),
      };
    }

    if (
      /^SELECT id, name, topics, created_at, latest_activity_at FROM journal_threads WHERE id = \$1 AND user_id = \$2 FOR UPDATE$/.test(
        text,
      )
    ) {
      const [threadId, userId] = params;
      assertUuid(threadId);
      return {
        rows: state.threads
          .filter((t) => t.id === threadId && t.user_id === userId)
          .map(threadRow),
      };
    }

    if (
      /^UPDATE journal_threads SET topics = \$3 WHERE id = \$1 AND user_id = \$2 RETURNING id, name, topics, created_at, latest_activity_at$/.test(
        text,
      )
    ) {
      const [threadId, userId, topics] = params;
      const rows = state.threads.filter((t) => t.id === threadId && t.user_id === userId);
      for (const row of rows) row.topics = clone(topics);
      return {
        rows: rows.map(threadRow),
      };
    }

    if (/^UPDATE journal_entries SET topics = \$3 WHERE thread_id = \$1 AND user_id = \$2$/.test(text)) {
      const [threadId, userId, topics] = params;
      const rows = state.entries.filter((e) => e.thread_id === threadId && e.user_id === userId);
      for (const row of rows) row.topics = clone(topics);
      return { rows: [], rowCount: rows.length };
    }

    if (
      /^DELETE FROM journal_entry_sources s USING journal_entries e WHERE s\.entry_id = e\.id AND e\.thread_id = \$1 AND e\.user_id = \$2 AND s\.kind = ANY\(\$3\)$/.test(
        text,
      )
    ) {
      const [threadId, userId, kinds] = params;
      const inThread = new Set(
        state.entries
          .filter((e) => e.thread_id === threadId && e.user_id === userId)
          .map((e) => e.id),
      );
      const kept = state.sources.filter((s) => !inThread.has(s.entry_id) || !kinds.includes(s.kind));
      const rowCount = state.sources.length - kept.length;
      state.sources = kept;
      return { rows: [], rowCount };
    }

    if (
      /^UPDATE journal_threads SET name = \$3 WHERE id = \$1 AND user_id = \$2 RETURNING id, name, topics, created_at, latest_activity_at$/.test(
        text,
      )
    ) {
      const [threadId, userId, name] = params;
      if (typeof name !== 'string' || !name.trim()) {
        throw pgError('23514', 'violates check constraint "journal_threads_name_not_empty"');
      }
      const rows = state.threads.filter((t) => t.id === threadId && t.user_id === userId);
      for (const row of rows) row.name = name;
      return {
        rows: rows.map(threadRow),
      };
    }

    if (/^DELETE FROM journal_threads WHERE id = \$1 AND user_id = \$2$/.test(text)) {
      const [threadId, userId] = params;
      assertUuid(threadId);
      const doomed = state.threads.filter((t) => t.id === threadId && t.user_id === userId);
      deleteThreads(doomed.map((t) => t.id));
      return { rows: [], rowCount: doomed.length };
    }

    if (text === DELETE_IDEA_SQL) {
      const [userId, ideaId] = params;
      assertUuid(ideaId);
      const doomed = state.ideas.filter((i) => i.id === ideaId && i.user_id === userId);
      state.ideas = state.ideas.filter((i) => !doomed.includes(i));
      return {
        rows: doomed.map(({ id, content, created_at, updated_at }) =>
          clone({ id, content, created_at, updated_at }),
        ),
      };
    }

    throw new Error(`unexpected SQL: ${text}`);
  };

  const poolQuery = async (sql, params) => {
    const result = await query(sql, params);
    if (snapshot) outsideTransaction.push([sql, params]);
    return result;
  };

  // Like pg: a client that is already checked out refuses to connect again.
  const connect = async () => ({
    query,
    release() {},
    async connect() {
      throw new Error('Client has already been connected. You cannot reuse a client.');
    },
  });

  return {
    query: poolQuery,
    connect,
    statements,
    failOn(pattern) {
      failOn = pattern;
    },
    // Another transaction holds the topic rows and has already updated the threads.
    // `finish` applies the rest when a statement waits for those rows, else after COMMIT.
    topicChangeInProgress(finish) {
      finishTopicChange = finish;
    },
    // Another transaction holds the threads and waits for their entries, so a
    // transaction that takes an entry before its thread deadlocks.
    contendForThreads() {
      threadsContended = true;
    },
    entries: () => clone(state.entries),
    sources: () => clone(state.sources),
    threads: () => clone(state.threads),
    customTopics: () => clone(state.customTopics),
    ideas: () => clone(state.ideas),
    seedIdea({ userId, content }) {
      const id = crypto.randomUUID();
      const now = clock();
      state.ideas.push({ id, user_id: userId, content, created_at: now, updated_at: now });
      return id;
    },
    seedEntry({ id, userId, content = 'seeded', topics = [], source = null, createdAt }) {
      const entry = {
        id: id ?? crypto.randomUUID(),
        user_id: userId,
        content,
        topics,
        created_at: createdAt ? new Date(createdAt) : clock(),
      };
      state.entries.push(entry);
      if (source) state.sources.push({ entry_id: entry.id, ...source });
      return entry.id;
    },
  };
};
