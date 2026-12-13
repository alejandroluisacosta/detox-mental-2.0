/**
 * In-memory stand-in for the users and journal_entries tables, answering only
 * the three aggregate queries the public stats service sends. It applies the
 * same rules the real SQL does: entries of deleted users are not counted,
 * the monthly series stops before `$1` (the start of the current month), and
 * topics are limited to the list in `$1`. Any other SQL throws, so a query that selects
 * entry rows (or drops a filter) fails the tests.
 */
const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

const monthKey = (date) => date.toISOString().slice(0, 7);

export const TOTALS_SQL = squash(`
  SELECT COUNT(*)::int AS entries,
         COUNT(DISTINCT e.user_id)::int AS journalers,
         (SELECT COUNT(*)::int FROM users WHERE deleted_at IS NULL) AS members,
         to_char(date_trunc('month', MIN(e.created_at) AT TIME ZONE 'UTC'), 'YYYY-MM') AS first_month
  FROM journal_entries e
  JOIN users u ON u.id = e.user_id
  WHERE u.deleted_at IS NULL
`);

export const MONTHLY_SQL = squash(`
  SELECT to_char(date_trunc('month', e.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
         COUNT(*)::int AS entries
  FROM journal_entries e
  JOIN users u ON u.id = e.user_id
  WHERE u.deleted_at IS NULL AND e.created_at < $1
  GROUP BY 1
  ORDER BY 1
`);

export const TOPICS_SQL = squash(`
  SELECT t.topic,
         COUNT(*)::int AS entries
  FROM journal_entries e
  JOIN users u ON u.id = e.user_id
  CROSS JOIN LATERAL unnest(e.topics) AS t(topic)
  WHERE u.deleted_at IS NULL AND t.topic = ANY($1)
  GROUP BY t.topic
`);

export const memoryPublicStatsDb = ({ users = [], entries = [] } = {}, { fail = false } = {}) => ({
  async query(sql, params = []) {
    if (fail) throw new Error('connection refused');
    const text = squash(sql);
    const live = new Set(users.filter((u) => !u.deleted_at).map((u) => u.id));
    const counted = entries.filter((e) => live.has(e.user_id));
    const group = (rows, keyOf) => {
      const groups = new Map();
      for (const row of rows) {
        for (const key of keyOf(row)) {
          const g = groups.get(key) ?? { entries: 0, people: new Set() };
          g.entries += 1;
          g.people.add(row.user_id);
          groups.set(key, g);
        }
      }
      return groups;
    };

    if (text === TOTALS_SQL) {
      return {
        rows: [{
          entries: counted.length,
          journalers: new Set(counted.map((e) => e.user_id)).size,
          members: live.size,
          first_month: counted.length
            ? monthKey(new Date(Math.min(...counted.map((e) => e.created_at.getTime()))))
            : null,
        }],
      };
    }

    if (text === MONTHLY_SQL) {
      const [before] = params;
      const groups = group(counted.filter((e) => e.created_at < before), (e) => [monthKey(e.created_at)]);
      return {
        rows: [...groups.keys()].sort().map((month) => ({
          month,
          entries: groups.get(month).entries,
        })),
      };
    }

    if (text === TOPICS_SQL) {
      const [allowed] = params;
      const groups = group(counted, (e) => e.topics.filter((t) => allowed.includes(t)));
      return {
        rows: [...groups.keys()].map((topic) => ({
          topic,
          entries: groups.get(topic).entries,
        })),
      };
    }

    throw new Error(`memoryPublicStatsDb: unexpected query: ${text}`);
  },
});
