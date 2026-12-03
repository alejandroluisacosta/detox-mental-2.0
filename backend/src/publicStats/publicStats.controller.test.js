import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPublicStats } from './publicStats.controller.js';
import { memoryPublicStatsDb } from './publicStats.testDb.js';

const NOW = new Date('2026-12-03T12:00:00Z');

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    set(name, value) {
      res.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
};

/** Builds a seed where `count` new people each write one entry. */
const seed = () => {
  const users = [];
  const entries = [];
  let n = 0;
  const api = {
    users,
    entries,
    people(count, { at = '2026-10-15T10:00:00Z', topics = [], deleted = false, content = 'a private thought' } = {}) {
      for (let i = 0; i < count; i += 1) {
        n += 1;
        const id = `user-${n}`;
        users.push({ id, deleted_at: deleted ? new Date('2026-11-01T00:00:00Z') : null });
        entries.push({ user_id: id, content, topics, created_at: new Date(at) });
      }
      return api;
    },
  };
  return api;
};

const run = async (data, options) => {
  const res = mockRes();
  await getPublicStats({ db: memoryPublicStatsDb(data, options), now: NOW }, res);
  return res;
};

test('public stats report all-time totals once ten people have journaled', async () => {
  const res = await run(seed().people(12));

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.totals, { entries: 12, journalers: 12, members: 12 });
});

test('public stats hide journal totals while fewer than ten people have journaled', async () => {
  const res = await run(seed().people(9));

  assert.equal(res.body.totals.entries, null);
  assert.equal(res.body.totals.journalers, null);
  assert.equal(res.body.totals.members, 9);
});

test('a month with nine journalers is hidden and a month with ten is shown', async () => {
  const data = seed()
    .people(9, { at: '2026-09-10T10:00:00Z' })
    .people(10, { at: '2026-10-10T10:00:00Z' });

  const res = await run(data);

  assert.deepEqual(res.body.monthly, [
    { month: '2026-09', entries: null, journalers: null },
    { month: '2026-10', entries: 10, journalers: 10 },
  ]);
});

test('the current, unfinished month is left out of the monthly series', async () => {
  const data = seed()
    .people(10, { at: '2026-11-20T10:00:00Z' })
    .people(10, { at: '2026-12-01T00:00:00Z' });

  const res = await run(data);

  assert.deepEqual(res.body.monthly.map((m) => m.month), ['2026-11']);
  assert.equal(res.body.totals.entries, 20);
});

test('entries of deleted accounts are not counted', async () => {
  const data = seed().people(10).people(5, { deleted: true });

  const res = await run(data);

  assert.deepEqual(res.body.totals, { entries: 10, journalers: 10, members: 10 });
});

test('topics show only built-in topics used by at least ten people', async () => {
  const data = seed()
    .people(10, { topics: ['work', 'private', 'My breakup'] })
    .people(9, { topics: ['wisdom'] });

  const res = await run(data);

  assert.deepEqual(res.body.topics, [{ topic: 'work', entries: 10 }]);
});

test('topics are ordered by how many entries use them', async () => {
  const data = seed()
    .people(10, { topics: ['work'] })
    .people(12, { topics: ['reflection'] });

  const res = await run(data);

  assert.deepEqual(res.body.topics.map((t) => t.topic), ['reflection', 'work']);
});

test('no entry text or user id appears in the public response', async () => {
  const res = await run(seed().people(10, { content: 'my secret diary line' }));

  const json = JSON.stringify(res.body);
  assert.doesNotMatch(json, /secret diary/);
  assert.doesNotMatch(json, /user-\d/);
});

test('public stats may be cached by shared caches so readers do not hit the database', async () => {
  const res = await run(seed().people(10));

  assert.match(res.headers['cache-control'], /public/);
  assert.match(res.headers['cache-control'], /s-maxage=\d+/);
});

test('a database failure returns 500 without exposing the error', async () => {
  const res = await run({}, { fail: true });

  assert.equal(res.statusCode, 500);
  assert.doesNotMatch(JSON.stringify(res.body), /connection refused/);
});
