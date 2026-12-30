import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { runHandler } from '../errors/runHandler.testHelper.js';
import {
  deleteJournalThread,
  getJournalThreads,
  patchJournalThread,
  postJournalThread,
  postJournalThreadStep,
} from './journalThreads.controller.js';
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
  await runHandler(handler, { headers: { 'accept-language': 'en' }, query: {}, ...req }, res);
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
  assert.deepEqual(Object.keys(foreign.body).sort(), ['code', 'message']);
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

for (const [change, apply, expected] of [
  ['deleted', (topics) => topics.filter((topic) => topic !== 'Family'), ['work']],
  ['renamed', (topics) => topics.map((topic) => (topic === 'Family' ? 'Home' : topic)), ['work', 'Home']],
]) {
  test(`a thread started while its Custom Topic is being ${change} does not keep the old name`, async () => {
    const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'] } });
    const entryId = db.seedEntry({ userId: USER_A, topics: ['work', 'Family'] });
    db.topicChangeInProgress((state) => {
      for (const row of [...state.entries]) row.topics = apply(row.topics);
    });

    const res = await start(db, { entryId, name: 'An idea' });

    assert.equal(res.statusCode, 201);
    assert.deepEqual(db.threads()[0].topics, expected);
    assert.deepEqual(db.entries()[0].topics, expected);
  });
}

test("deleting a thread's only Step while another request holds the thread does not deadlock", async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({ userId: USER_A });
  await start(db, { entryId, name: 'Busy' });
  db.contendForThreads();

  const res = await silenced(() => removeEntry(db, entryId));

  assert.equal(res.statusCode, 204);
  assert.equal(db.threads().length, 0);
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

test("user A cannot delete user B's only Step: B keeps the entry and the thread", async () => {
  const db = memoryJournalDb();
  const entryOfB = db.seedEntry({ userId: USER_B, content: 'B only' });
  await start(db, { entryId: entryOfB, name: 'B thread' }, USER_B);

  const res = await removeEntry(db, entryOfB, USER_A);

  assert.equal(res.statusCode, 404);
  const entriesOfB = await listEntries(db, USER_B);
  assert.deepEqual(entriesOfB.body.entries.map((e) => [e.id, e.thread?.name]), [[entryOfB, 'B thread']]);
  const threadsOfB = await listThreads(db, USER_B);
  assert.deepEqual(threadsOfB.body.threads.map((t) => [t.name, t.stepCount]), [['B thread', 1]]);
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

const tickingClock = (start = '2026-12-01T10:00:00.000Z') => {
  let t = new Date(start).getTime();
  return () => new Date((t += 60_000));
};

const addStep = (db, threadId, body, userId = USER_A) =>
  call(postJournalThreadStep, { user: { id: userId }, db, params: { id: threadId }, body });

const listThreads = (db, userId = USER_A, query = {}) =>
  call(getJournalThreads, { user: { id: userId }, db, query });

const startFrom = async (db, { userId = USER_A, name = 'Idea', ...seed } = {}) => {
  const entryId = db.seedEntry({ userId, ...seed });
  const res = await start(db, { entryId, name }, userId);
  return res.body.thread;
};

test("a new Step is the newest, with the thread's Topics and no Source, whatever the client sends", async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const thread = await startFrom(db, { topics: ['books', 'wisdom'], name: 'Leer a Séneca' });

  const res = await addStep(db, thread.id, {
    content: '  Second thought  ',
    topics: ['work'],
    source: { title: 'De Brevitate Vitae' },
  });

  assert.equal(res.statusCode, 201);
  const { entry } = res.body;
  assert.equal(entry.content, 'Second thought');
  assert.deepEqual(entry.topics, ['books', 'wisdom']);
  assert.equal(entry.source, null);
  assert.deepEqual(entry.thread, { id: thread.id, name: 'Leer a Séneca', step: 2 });
  assert.equal(db.sources().length, 0);
});

test('a Step written from an owned Writing Idea deletes that idea', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const { id } = await startFrom(db);
  const writingIdeaId = db.seedIdea({ userId: USER_A, content: 'Call Ana' });
  const foreign = db.seedIdea({ userId: USER_B, content: 'B private thought' });

  const res = await addStep(db, id, { content: 'Call Ana\nDone.', writingIdeaId });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.entry.thread.step, 2);
  assert.deepEqual(db.ideas().map((idea) => idea.id), [foreign]);

  assert.equal((await addStep(db, id, { content: 'x', writingIdeaId: foreign })).statusCode, 201);
  assert.deepEqual(db.ideas().map((idea) => idea.id), [foreign]);
});

test('when a Step is not saved, its Writing Idea is kept', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const { id } = await startFrom(db);
  const writingIdeaId = db.seedIdea({ userId: USER_A, content: 'Call Ana' });

  const missing = await addStep(db, crypto.randomUUID(), { content: 'x', writingIdeaId });
  assert.equal(missing.statusCode, 404);
  assert.equal(db.ideas().length, 1);

  for (const failure of [
    /^INSERT INTO journal_entries/,
    /^DELETE FROM writing_ideas/,
    /^UPDATE journal_threads SET latest_activity_at/,
  ]) {
    db.failOn(failure);
    const failed = await silenced(() => addStep(db, id, { content: 'x', writingIdeaId }));
    assert.equal(failed.statusCode, 500, String(failure));
    assert.equal(db.entries().length, 1, String(failure));
    assert.equal(db.ideas().length, 1, String(failure));
  }
});

test('a Step follows the entry content rules and nothing is saved when it fails them', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const thread = await startFrom(db);

  for (const content of [undefined, '', '   ', 7, 'x'.repeat(10001)]) {
    const res = await addStep(db, thread.id, { content });
    assert.equal(res.statusCode, 400, JSON.stringify(content));
  }
  assert.equal(db.entries().length, 1);

  const longest = await addStep(db, thread.id, { content: 'x'.repeat(10000) });
  assert.equal(longest.statusCode, 201);
});

test('threads are listed by latest activity, so adding a Step moves its thread to the top', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const older = await startFrom(db, { name: 'Older', content: 'First of older', topics: ['work'] });
  const newer = await startFrom(db, { name: 'Newer' });

  const before = await listThreads(db);
  assert.deepEqual(before.body.threads.map((t) => t.name), ['Newer', 'Older']);

  await addStep(db, older.id, { content: 'Second of older' });
  await addStep(db, older.id, { content: 'Third of older' });

  const after = await listThreads(db);
  assert.equal(after.statusCode, 200);
  assert.deepEqual(after.body.threads.map((t) => t.id), [older.id, newer.id]);
  const [top] = after.body.threads;
  assert.deepEqual(top.topics, ['work']);
  assert.equal(top.stepCount, 3);
  assert.deepEqual(
    top.steps.map((s) => [s.content, s.thread.step]),
    [['First of older', 1], ['Second of older', 2], ['Third of older', 3]],
  );
  assert.ok(new Date(top.latestActivityAt) > new Date(after.body.threads[1].latestActivityAt));
});

test('deleting a middle Step closes the gap: later Steps renumber', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const thread = await startFrom(db, { content: 'One' });
  const two = await addStep(db, thread.id, { content: 'Two' });
  await addStep(db, thread.id, { content: 'Three' });

  await removeEntry(db, two.body.entry.id);

  const res = await listThreads(db);
  assert.deepEqual(
    res.body.threads[0].steps.map((s) => [s.content, s.thread.step]),
    [['One', 1], ['Three', 2]],
  );
  assert.equal(res.body.threads[0].stepCount, 2);
});

test('a user with no threads gets an empty list', async () => {
  const db = memoryJournalDb();
  db.seedEntry({ userId: USER_A });

  const res = await listThreads(db);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.threads, []);
});

test("user A cannot list user B's threads or add a Step to them", async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const threadOfB = await startFrom(db, { userId: USER_B, name: 'B only' });

  const listed = await listThreads(db, USER_A);
  const added = await addStep(db, threadOfB.id, { content: 'Intruder' }, USER_A);

  assert.deepEqual(listed.body.threads, []);
  assert.equal(added.statusCode, 404);
  assert.deepEqual(Object.keys(added.body).sort(), ['code', 'message']);
  assert.equal(db.entries().length, 1);
  const forB = await listThreads(db, USER_B);
  assert.equal(forB.body.threads[0].stepCount, 1);
});

test('adding a Step to a thread that does not exist is a 404, even for a malformed id', async () => {
  const db = memoryJournalDb();

  for (const id of [crypto.randomUUID(), 'not-a-uuid']) {
    const res = await addStep(db, id, { content: 'Lost' });
    assert.equal(res.statusCode, 404, id);
  }
  assert.equal(db.entries().length, 0);
});

test('when bumping the latest activity fails, the Step is rolled back', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const thread = await startFrom(db);
  db.failOn(/^UPDATE journal_threads SET latest_activity_at/);

  const res = await silenced(() => addStep(db, thread.id, { content: 'Doomed' }));

  assert.equal(res.statusCode, 500);
  assert.equal(db.entries().length, 1);
});

const patchThread = (db, id, body, userId = USER_A) =>
  call(patchJournalThread, { user: { id: userId }, db, params: { id }, body });

test('retagging a thread changes the thread and every Step, and nothing else', async () => {
  const db = memoryJournalDb({ clock: tickingClock(), customTopics: { [USER_A]: ['Family'] } });
  const thread = await startFrom(db);
  await addStep(db, thread.id, { content: 'Second' });
  await addStep(db, thread.id, { content: 'Third' });
  const outside = db.seedEntry({ userId: USER_A, topics: ['work'] });

  const res = await patchThread(db, thread.id, { topics: ['wisdom', 'Family', 'private'] });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.thread.topics, ['wisdom', 'Family', 'private']);
  assert.equal(res.body.thread.latestActivityAt.getTime(), db.threads()[0].latest_activity_at.getTime());
  assert.deepEqual(
    res.body.thread.steps.map((step) => step.topics),
    Array(3).fill(['wisdom', 'Family', 'private']),
  );
  const listed = await listEntries(db);
  for (const entry of listed.body.entries) {
    assert.deepEqual(
      entry.topics,
      entry.id === outside ? ['work'] : ['wisdom', 'Family', 'private'],
    );
  }
});

test('invalid Topics are a 400 and change nothing', async () => {
  const db = memoryJournalDb({ customTopics: { [USER_B]: ['Theirs'] } });
  const thread = await startFrom(db, { topics: ['reflection'] });
  const invalid = [
    ['work', 'wisdom', 'worries', 'private'],
    ['work', 'work'],
    ['books', 'podcasts'],
    ['Theirs'],
    'work',
  ];

  for (const topics of invalid) {
    const res = await patchThread(db, thread.id, { topics });
    assert.equal(res.statusCode, 400, JSON.stringify(topics));
  }
  assert.equal((await patchThread(db, thread.id, {})).statusCode, 400);
  assert.deepEqual(db.threads()[0].topics, thread.topics);
  assert.deepEqual(db.entries()[0].topics, thread.topics);
});

const threadWithSource = async (db, topic, source) => {
  const entryId = db.seedEntry({ userId: USER_A, topics: [topic, 'work'], source });
  const res = await start(db, { entryId, name: 'Cited' });
  return res.body.thread;
};

for (const [topic, source] of [
  ['books', { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius', episode: null }],
  ['podcasts', { kind: 'podcast', title: 'Hidden Brain', author: null, episode: '12' }],
]) {
  test(`removing ${topic} deletes that Source from the thread's Steps only`, async () => {
    const db = memoryJournalDb({ clock: tickingClock() });
    const thread = await threadWithSource(db, topic, source);
    const outside = db.seedEntry({ userId: USER_A, topics: [topic], source });

    const kept = await patchThread(db, thread.id, { topics: [topic] });
    assert.equal(kept.body.thread.steps[0].source.kind, source.kind);

    const res = await patchThread(db, thread.id, { topics: ['work'] });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.thread.steps[0].source, null);
    assert.deepEqual(db.sources().map((s) => s.entry_id), [outside]);
  });
}

test('when any write fails, the thread, its Steps and their Sources are unchanged', async () => {
  const writes = [
    /^UPDATE journal_threads SET topics/,
    /^UPDATE journal_entries SET topics/,
    /^DELETE FROM journal_entry_sources/,
  ];
  for (const write of writes) {
    const db = memoryJournalDb({ clock: tickingClock() });
    const thread = await threadWithSource(db, 'books', {
      kind: 'book', title: 'Meditations', author: null, episode: null,
    });
    await addStep(db, thread.id, { content: 'Second' });
    const before = [db.threads(), db.entries(), db.sources()];
    db.failOn(write);

    const res = await silenced(() => patchThread(db, thread.id, { topics: ['wisdom'] }));

    assert.equal(res.statusCode, 500, String(write));
    assert.deepEqual([db.threads(), db.entries(), db.sources()], before, String(write));
  }
});

test("user A cannot retag user B's thread", async () => {
  const db = memoryJournalDb();
  const entryId = db.seedEntry({
    userId: USER_B,
    topics: ['books'],
    source: { kind: 'book', title: 'Theirs', author: null, episode: null },
  });
  const started = await start(db, { entryId, name: 'B only' }, USER_B);

  const res = await patchThread(db, started.body.thread.id, { topics: ['work'] }, USER_A);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'message']);
  assert.deepEqual(db.threads()[0].topics, ['books']);
  assert.deepEqual(db.entries()[0].topics, ['books']);
  assert.equal(db.sources().length, 1);
});

test('retagging a thread that does not exist is a 404, even for a malformed id', async () => {
  const db = memoryJournalDb();

  for (const id of [crypto.randomUUID(), 'not-a-uuid']) {
    const res = await patchThread(db, id, { topics: ['work'] });
    assert.equal(res.statusCode, 404, id);
  }
});

const search = async (db, q, userId = USER_A) => {
  const res = await listThreads(db, userId, { q });
  assert.equal(res.statusCode, 200);
  return res.body.threads.map((t) => t.name);
};

test('search matches a thread name or the text of any Step, ignoring accents and case', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const meeting = await startFrom(db, { name: 'Reunión de equipo', content: 'Ir preparado' });
  await startFrom(db, { name: 'Viaje', content: 'Maletas' });
  const brother = await startFrom(db, { name: 'Mi hermano', content: 'Llamarle' });
  await addStep(db, brother.id, { content: 'Proponer un CAFÉ el sábado' });

  assert.deepEqual(await search(db, 'equipo'), [meeting.name]);
  assert.deepEqual(await search(db, 'reunion'), [meeting.name]);
  assert.deepEqual(await search(db, '  REUNIÓN '), [meeting.name]);
  assert.deepEqual(await search(db, 'cafe el sabado'), [brother.name]);
  assert.deepEqual(await search(db, 'inexistente'), []);
});

test('search results keep the latest-activity order, and a blank q lists everything', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const older = await startFrom(db, { name: 'Plan viejo' });
  await startFrom(db, { name: 'Plan nuevo' });
  await startFrom(db, { name: 'Otra cosa' });
  await addStep(db, older.id, { content: 'Sigo' });

  assert.deepEqual(await search(db, 'plan'), ['Plan viejo', 'Plan nuevo']);
  for (const q of ['', '   ', undefined, ['plan', 'otra']]) {
    assert.deepEqual(await search(db, q), ['Plan viejo', 'Otra cosa', 'Plan nuevo'], JSON.stringify(q));
  }
});

test("search never returns another user's threads", async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  await startFrom(db, { userId: USER_B, name: 'Secreto de B', content: 'contraseña compartida' });
  await startFrom(db, { name: 'Nota de A', content: 'otra cosa' });

  assert.deepEqual(await search(db, 'secreto'), []);
  assert.deepEqual(await search(db, 'contrasena'), []);
  assert.deepEqual(await search(db, 'secreto', USER_B), ['Secreto de B']);
});

test('renaming trims the name and shows it on every Step, keeping Topics and activity', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const thread = await startFrom(db, { name: 'Old name', topics: ['work'] });
  await addStep(db, thread.id, { content: 'Second' });
  const [before] = db.threads();

  const res = await patchThread(db, thread.id, { name: '  New name  ' });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.thread.name, 'New name');
  assert.deepEqual(res.body.thread.topics, ['work']);
  assert.deepEqual(res.body.thread.latestActivityAt, before.latest_activity_at);
  const listed = await listEntries(db);
  assert.deepEqual(
    listed.body.entries.map((entry) => entry.thread.name),
    ['New name', 'New name'],
  );
});

test('a blank, non-text or too-long new name is a 400 and changes nothing, Topics included', async () => {
  const db = memoryJournalDb();
  const thread = await startFrom(db, { name: 'Kept', topics: ['work'] });

  for (const name of ['', '   ', null, 42, 'x'.repeat(81)]) {
    const res = await patchThread(db, thread.id, { name, topics: ['wisdom'] });
    assert.equal(res.statusCode, 400, JSON.stringify(name));
  }
  assert.equal(db.threads()[0].name, 'Kept');
  assert.deepEqual(db.threads()[0].topics, ['work']);
  assert.equal((await patchThread(db, thread.id, { name: 'x'.repeat(80) })).statusCode, 200);
});

test('name and Topics can change in one request', async () => {
  const db = memoryJournalDb();
  const thread = await startFrom(db, { topics: ['work'] });

  const res = await patchThread(db, thread.id, { name: 'Both', topics: ['wisdom'] });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.thread.name, 'Both');
  assert.deepEqual(res.body.thread.topics, ['wisdom']);
});

test("user A cannot rename user B's thread", async () => {
  const db = memoryJournalDb();
  const threadOfB = await startFrom(db, { userId: USER_B, name: 'B only' });

  const res = await patchThread(db, threadOfB.id, { name: 'Stolen' }, USER_A);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'message']);
  assert.equal(db.threads()[0].name, 'B only');
});

const removeThread = (db, id, userId = USER_A) =>
  call(deleteJournalThread, { user: { id: userId }, db, params: { id } });

test('deleting a thread keeps its entries as ordinary entries with their Topics and Sources', async () => {
  const db = memoryJournalDb({ clock: tickingClock() });
  const source = { kind: 'book', title: 'Meditations', author: null, episode: null };
  const thread = await threadWithSource(db, 'books', source);
  await addStep(db, thread.id, { content: 'Second' });
  const other = await startFrom(db, { name: 'Untouched' });

  const res = await removeThread(db, thread.id);

  assert.equal(res.statusCode, 204);
  assert.deepEqual(db.threads().map((t) => t.id), [other.id]);
  const listed = await listEntries(db);
  const freed = listed.body.entries.filter((entry) => entry.thread === null);
  assert.equal(freed.length, 2);
  for (const entry of freed) assert.deepEqual(entry.topics, ['books', 'work']);
  assert.equal(freed.filter((entry) => entry.source?.title === 'Meditations').length, 1);
});

test("user A cannot delete user B's thread", async () => {
  const db = memoryJournalDb();
  const threadOfB = await startFrom(db, { userId: USER_B, name: 'B only' });

  const res = await removeThread(db, threadOfB.id, USER_A);

  assert.equal(res.statusCode, 404);
  assert.equal(db.threads().length, 1);
  assert.equal(db.entries()[0].thread_id, threadOfB.id);
});

test('deleting a thread that does not exist is a 404, even for a malformed id', async () => {
  const db = memoryJournalDb();

  for (const id of [crypto.randomUUID(), 'not-a-uuid']) {
    const res = await removeThread(db, id);
    assert.equal(res.statusCode, 404, id);
  }
});

test('a failed delete is a 500 and the thread stays', async () => {
  const db = memoryJournalDb();
  const thread = await startFrom(db);
  db.failOn(/^DELETE FROM journal_threads/);

  const res = await silenced(() => removeThread(db, thread.id));

  assert.equal(res.statusCode, 500);
  assert.equal(db.threads().length, 1);
});
