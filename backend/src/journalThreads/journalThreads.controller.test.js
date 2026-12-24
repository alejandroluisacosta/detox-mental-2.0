import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postJournalThread } from './journalThreads.controller.js';
import {
  deleteJournalEntry,
  getJournalEntries,
  getJournalMemory,
  patchJournalEntryTopics,
} from '../journalEntries/journalEntries.controller.js';
import { memoryJournalDb } from '../journalEntries/journalEntries.testDb.js';

const USER_A = 'user-a';
const USER_B = 'user-b';

const mockRes = () => {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    send() {
      return res;
    },
  };
  return res;
};

const call = async (handler, req) => {
  const res = mockRes();
  await handler({ headers: { 'accept-language': 'en' }, query: {}, ...req }, res);
  return res;
};

const start = (db, body, userId = USER_A, locale = 'en') =>
  call(postJournalThread, { user: { id: userId }, db, body, headers: { 'accept-language': locale } });

const listEntries = (db, userId = USER_A) =>
  call(getJournalEntries, { user: { id: userId }, db });

const silenced = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
};

test('starting a thread makes the entry Step 1 and copies its Topics', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A, content: 'An idea', topics: ['work', 'wisdom'] });
  const otherId = db.seedEntry({ userId: USER_A, content: 'Unrelated' });

  const res = await start(db, { entryId, name: '  Hablar con Ana  ' });

  assert.equal(res.statusCode, 201);
  const { thread } = res.body;
  assert.equal(thread.name, 'Hablar con Ana');
  assert.deepEqual(thread.topics, ['work', 'wisdom']);
  assert.equal(thread.stepCount, 1);
  assert.deepEqual(thread.steps.map((step) => step.id), [entryId]);
  assert.deepEqual(thread.steps[0].thread, { id: thread.id, name: 'Hablar con Ana', step: 1 });

  const listed = await listEntries(db);
  const byId = Object.fromEntries(listed.body.entries.map((entry) => [entry.id, entry]));
  assert.deepEqual(byId[entryId].thread, { id: thread.id, name: 'Hablar con Ana', step: 1 });
  assert.equal(byId[otherId].thread, null);
});

test('a missing, blank, non-text or too-long name is a 400 and starts nothing', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });

  for (const name of [undefined, '', '   ', 42, 'x'.repeat(81)]) {
    const res = await start(db, { entryId, name });
    assert.equal(res.statusCode, 400, JSON.stringify(name));
  }
  assert.equal(db.threads().length, 0);

  const longest = await start(db, { entryId, name: ` ${'x'.repeat(80)} ` });
  assert.equal(longest.statusCode, 201);
});

test('an entry already in a thread is a 409 and stays in its first thread', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });
  const first = await start(db, { entryId, name: 'First' });

  const second = await start(db, { entryId, name: 'Second' });

  assert.equal(second.statusCode, 409);
  assert.equal(db.threads().length, 1);
  const listed = await listEntries(db);
  assert.equal(listed.body.entries[0].thread.id, first.body.thread.id);
});

test("user A cannot start a thread from user B's entry, or from one that doesn't exist", async () => {
  const db = memoryJournalDb();
  const entryOfB = db.seedEntry({ userId: USER_B, content: 'B only' });

  const foreign = await start(db, { entryId: entryOfB, name: 'Mine now' }, USER_A);
  const missing = await start(db, { entryId: 'no-such-entry', name: 'Ghost' }, USER_A);

  assert.equal(foreign.statusCode, 404);
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(Object.keys(foreign.body), ['message']);
  assert.equal(db.threads().length, 0);
  const listedForB = await listEntries(db, USER_B);
  assert.equal(listedForB.body.entries[0].thread, null);
});

test('a missing entryId is a 400', async () => {
  const db = memoryJournalDb();

  const res = await start(db, { name: 'No entry' });

  assert.equal(res.statusCode, 400);
});

test('when linking the entry fails, the new thread is rolled back', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });
  db.failOn(/^UPDATE journal_entries SET thread_id/);

  const res = await silenced(() => start(db, { entryId, name: 'Doomed' }));

  assert.equal(res.statusCode, 500);
  assert.equal(db.threads().length, 0);
  assert.equal(db.entries()[0].thread_id ?? null, null);
});

const patchTopics = (db, id, topics, locale = 'en', userId = USER_A) =>
  call(patchJournalEntryTopics, {
    user: { id: userId },
    db,
    params: { id },
    body: { topics },
    headers: { 'accept-language': locale },
  });

const removeEntry = (db, id, userId = USER_A) =>
  call(deleteJournalEntry, { user: { id: userId }, db, params: { id } });

test("a Step's Topics cannot be edited per entry: 409 with a localized message", async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A, topics: ['work'] });
  await start(db, { entryId, name: 'Locked' });

  const en = await patchTopics(db, entryId, ['wisdom'], 'en');
  const es = await patchTopics(db, entryId, ['wisdom'], 'es');

  assert.equal(en.statusCode, 409);
  assert.equal(es.statusCode, 409);
  assert.notEqual(en.body.message, es.body.message);
  assert.deepEqual(db.entries()[0].topics, ['work']);
});

test('editing Topics of an entry outside a thread still works and returns thread null', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A, topics: ['work'] });

  const res = await patchTopics(db, entryId, ['wisdom']);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.entry.topics, ['wisdom']);
  assert.equal(res.body.entry.thread, null);
});

test("user A gets 404, not 409, patching Topics on user B's Step", async () => {
  const db = memoryJournalDb();
  const entryOfB = db.seedEntry({ userId: USER_B, topics: ['work'] });
  await start(db, { entryId: entryOfB, name: 'B thread' }, USER_B);

  const res = await patchTopics(db, entryOfB, ['wisdom'], 'en', USER_A);

  assert.equal(res.statusCode, 404);
});

test("deleting a thread's only Step deletes the thread too", async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });
  const keptId = db.seedEntry({ userId: USER_A });
  await start(db, { entryId, name: 'Short-lived' });
  await start(db, { entryId: keptId, name: 'Survivor' });

  const res = await removeEntry(db, entryId);

  assert.equal(res.statusCode, 204);
  assert.deepEqual(db.threads().map((t) => t.name), ['Survivor']);
});

test('when deleting the emptied thread fails, the Step is not deleted either', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });
  await start(db, { entryId, name: 'Sticky' });
  db.failOn(/^DELETE FROM journal_threads/);

  const res = await silenced(() => removeEntry(db, entryId));

  assert.equal(res.statusCode, 500);
  assert.equal(db.entries().length, 1);
  assert.equal(db.threads().length, 1);
});

test('On This Day entries carry their thread', async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A, createdAt: '2025-11-19T09:00:00.000Z' });
  const started = await start(db, { entryId, name: 'Anniversary idea' });

  const res = await call(getJournalMemory, {
    user: { id: USER_A },
    db,
    now: new Date('2026-11-19T15:00:00.000Z'),
  });

  assert.deepEqual(res.body.memory.entries[0].thread, {
    id: started.body.thread.id,
    name: 'Anniversary idea',
    step: 1,
  });
});
