import crypto from 'node:crypto';

// Answers only the SQL the service sends; any other query throws.

const pgError = (code, message) => Object.assign(new Error(message), { code });

export const memoryJournalDb = ({
  customTopics = {},
  clock = () => new Date('2026-12-01T10:00:00.000Z'),
} = {}) => {
  let state = {
    entries: [],
    sources: [],
    topics: Object.entries(customTopics).flatMap(([userId, names]) =>
      names.map((name) => ({ id: `topic-${userId}-${name}`, user_id: userId, name })),
    ),
  };
  let snapshot = null;
  let failOn = null;
  const statements = [];
  const clone = (value) => structuredClone(value);

  const joined = (entry) => {
    const source = state.sources.find((s) => s.entry_id === entry.id);
    return {
      id: entry.id,
      content: entry.content,
      topics: entry.topics,
      created_at: entry.created_at,
      source_kind: source?.kind ?? null,
      source_title: source?.title ?? null,
      source_author: source?.author ?? null,
      source_episode: source?.episode ?? null,
    };
  };

  const query = async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    statements.push(text);
    if (failOn && failOn.test(text)) throw new Error('simulated database failure');

    if (text === 'BEGIN') {
      snapshot = clone(state);
      return { rows: [] };
    }
    if (text === 'COMMIT') {
      snapshot = null;
      return { rows: [] };
    }
    if (text === 'ROLLBACK') {
      if (snapshot) state = snapshot;
      snapshot = null;
      return { rows: [] };
    }

    if (/^SELECT id, name, created_at FROM journal_custom_topics WHERE user_id = \$1/.test(text)) {
      return {
        rows: state.topics
          .filter((t) => t.user_id === params[0])
          .map((t) => ({ id: t.id, name: t.name, created_at: clock() })),
      };
    }

    if (
      /^SELECT t\.id, t\.name, t\.created_at, \(SELECT COUNT\(\*\)::int FROM journal_entries e WHERE e\.user_id = t\.user_id AND t\.name = ANY\(e\.topics\)\) AS entry_count FROM journal_custom_topics t WHERE t\.user_id = \$1 ORDER BY t\.created_at ASC$/.test(
        text,
      )
    ) {
      return {
        rows: state.topics
          .filter((t) => t.user_id === params[0])
          .map((t) => ({
            id: t.id,
            name: t.name,
            created_at: clock(),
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
      const index = state.topics.findIndex((t) => t.id === topicId && t.user_id === userId);
      if (index === -1) return { rows: [] };
      const [removed] = state.topics.splice(index, 1);
      return { rows: [{ name: removed.name }] };
    }

    if (
      /^UPDATE journal_entries SET topics = array_remove\(topics, \$2\) WHERE user_id = \$1 AND topics @> ARRAY\[\$2\]::text\[\]$/.test(
        text,
      )
    ) {
      const [userId, name] = params;
      for (const entry of state.entries) {
        if (entry.user_id === userId && entry.topics.includes(name)) {
          entry.topics = entry.topics.filter((topic) => topic !== name);
        }
      }
      return { rows: [] };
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
      /^SELECT e\.id, e\.content, e\.topics, e\.created_at, s\.kind AS source_kind, s\.title AS source_title, s\.author AS source_author, s\.episode AS source_episode FROM journal_entries e LEFT JOIN journal_entry_sources s ON s\.entry_id = e\.id WHERE e\.user_id = \$1( AND \$2 = ANY\(e\.topics\))? ORDER BY e\.created_at DESC$/.test(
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
      /^SELECT e\.id, e\.content, e\.topics, e\.created_at, s\.kind AS source_kind, s\.title AS source_title, s\.author AS source_author, s\.episode AS source_episode FROM journal_entries e LEFT JOIN journal_entry_sources s ON s\.entry_id = e\.id WHERE e\.user_id = \$1 AND e\.created_at >= \$2 AND e\.created_at < \$3 ORDER BY e\.created_at ASC$/.test(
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

    if (/^DELETE FROM journal_entries WHERE id = \$1 AND user_id = \$2 RETURNING id$/.test(text)) {
      const [entryId, userId] = params;
      const index = state.entries.findIndex((e) => e.id === entryId && e.user_id === userId);
      if (index === -1) return { rows: [] };
      const [deleted] = state.entries.splice(index, 1);
      state.sources = state.sources.filter((s) => s.entry_id !== deleted.id);
      return { rows: [{ id: deleted.id }] };
    }

    if (
      /^UPDATE journal_entries SET topics = \$3 WHERE id = \$1 AND user_id = \$2 RETURNING id, content, topics, created_at$/.test(
        text,
      )
    ) {
      const [entryId, userId, topics] = params;
      const row = state.entries.find((e) => e.id === entryId && e.user_id === userId);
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

    throw new Error(`unexpected SQL: ${text}`);
  };

  return {
    query,
    statements,
    failOn(pattern) {
      failOn = pattern;
    },
    entries: () => clone(state.entries),
    topics: () => clone(state.topics),
    sources: () => clone(state.sources),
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
