import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteJournalEntry,
  getJournalEntries,
  getJournalMemory,
  patchJournalEntryTopics,
  postJournalEntry,
} from './journalEntries.controller.js';
import { memoryJournalDb } from './journalEntries.testDb.js';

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

const post = async (db, body, userId = USER_A) => {
  const res = mockRes();
  await postJournalEntry(
    { user: { id: userId }, db, body, headers: { 'accept-language': 'en' } },
    res,
  );
  return res;
};

const list = async (db, userId, query = {}) => {
  const res = mockRes();
  await getJournalEntries(
    { user: { id: userId }, db, query, headers: { 'accept-language': 'en' } },
    res,
  );
  return res;
};

const remove = async (db, userId, id) => {
  const res = mockRes();
  await deleteJournalEntry(
    { user: { id: userId }, db, params: { id }, headers: { 'accept-language': 'en' } },
    res,
  );
  return res;
};

const patch = async (db, userId, id, topics) => {
  const res = mockRes();
  await patchJournalEntryTopics(
    { user: { id: userId }, db, params: { id }, body: { topics }, headers: { 'accept-language': 'en' } },
    res,
  );
  return res;
};

const memory = async (db, userId, now) => {
  const res = mockRes();
  await getJournalMemory(
    { user: { id: userId }, db, now, query: {}, headers: { 'accept-language': 'en' } },
    res,
  );
  return res;
};

const silenced = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
};

test('a Books entry is saved with its Source in one request and comes back with it', async () => {
  const db = memoryJournalDb();

  const res = await post(db, {
    content: 'Great chapter on duty',
    topics: ['books'],
    source: { title: '  Meditations ', author: ' Marcus Aurelius  ' },
  });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.entry.source, {
    kind: 'book',
    title: 'Meditations',
    author: 'Marcus Aurelius',
  });
  assert.deepEqual(db.sources().map(({ kind, title, author }) => ({ kind, title, author })), [
    { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' },
  ]);

  const listed = await list(db, USER_A);
  assert.deepEqual(listed.body.entries[0].source, res.body.entry.source);
});

test('a Podcasts entry stores the show and episode', async () => {
  const db = memoryJournalDb();

  const res = await post(db, {
    content: 'Interesting interview',
    topics: ['work', 'podcasts'],
    source: { show: 'Founders', episode: '#312' },
  });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.entry.source, { kind: 'podcast', show: 'Founders', episode: '#312' });
  assert.deepEqual(
    db.sources().map(({ kind, title, author, episode }) => ({ kind, title, author, episode })),
    [{ kind: 'podcast', title: 'Founders', author: null, episode: '#312' }],
  );
});

test('a Source with only some fields keeps the rest empty', async () => {
  const db = memoryJournalDb();

  const res = await post(db, {
    content: 'x',
    topics: ['books'],
    source: { title: 'Meditations', author: '   ' },
  });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.entry.source, { kind: 'book', title: 'Meditations', author: null });
});

test('an all-empty Source stores no row and the entry has source null', async () => {
  const db = memoryJournalDb();

  const res = await post(db, {
    content: 'x',
    topics: ['podcasts'],
    source: { show: '  ', episode: '' },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.entry.source, null);
  assert.equal(db.sources().length, 0);
});

test('an entry tagged Books without a source field has source null', async () => {
  const db = memoryJournalDb();

  const res = await post(db, { content: 'x', topics: ['books'] });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.entry.source, null);
  assert.equal(db.sources().length, 0);
});

test('topics containing both Books and Podcasts are rejected', async () => {
  const db = memoryJournalDb();

  const res = await post(db, { content: 'x', topics: ['books', 'podcasts'] });

  assert.equal(res.statusCode, 400);
  assert.equal(db.entries().length, 0);
});

test('Books counts toward the three-topic limit', async () => {
  const db = memoryJournalDb();

  const res = await post(db, { content: 'x', topics: ['work', 'wisdom', 'private', 'books'] });

  assert.equal(res.statusCode, 400);
  assert.equal(db.entries().length, 0);
});

test('a Source without Books or Podcasts among the topics is rejected, even a custom one', async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Reading'] } });

  for (const topics of [[], ['work'], ['Reading']]) {
    const res = await post(db, { content: 'x', topics, source: { title: 'Meditations' } });
    assert.equal(res.statusCode, 400, JSON.stringify(topics));
  }
  assert.equal(db.entries().length, 0);
});

test('a Source with fields of the other kind is rejected', async () => {
  const db = memoryJournalDb();

  const book = await post(db, {
    content: 'x',
    topics: ['books'],
    source: { title: 'Meditations', episode: '#1' },
  });
  const bookShow = await post(db, { content: 'x', topics: ['books'], source: { show: 'Founders' } });
  const podcast = await post(db, {
    content: 'x',
    topics: ['podcasts'],
    source: { show: 'Founders', author: 'Someone' },
  });
  const podcastTitle = await post(db, { content: 'x', topics: ['podcasts'], source: { title: 'T' } });

  for (const res of [book, bookShow, podcast, podcastTitle]) assert.equal(res.statusCode, 400);
  assert.equal(db.entries().length, 0);
});

test('Source fields are limited to 120 / 80 / 80 characters after trimming', async () => {
  const db = memoryJournalDb();
  const pad = (n) => ` ${'x'.repeat(n)} `;

  const exact = await post(db, {
    content: 'x',
    topics: ['books'],
    source: { title: pad(120), author: pad(80) },
  });
  const exactPodcast = await post(db, {
    content: 'x',
    topics: ['podcasts'],
    source: { show: pad(120), episode: pad(80) },
  });
  assert.equal(exact.statusCode, 201);
  assert.equal(exactPodcast.statusCode, 201);

  const rejected = [
    ['books', { title: 'x'.repeat(121) }],
    ['books', { author: 'x'.repeat(81) }],
    ['podcasts', { show: 'x'.repeat(121) }],
    ['podcasts', { episode: 'x'.repeat(81) }],
  ];
  for (const [topic, source] of rejected) {
    const res = await post(db, { content: 'x', topics: [topic], source });
    assert.equal(res.statusCode, 400, JSON.stringify(source));
  }
  assert.equal(db.entries().length, 2);
});

test('a Source that is not an object of strings is rejected', async () => {
  const db = memoryJournalDb();

  for (const source of ['Meditations', ['Meditations'], { title: 42 }, { title: { a: 1 } }]) {
    const res = await post(db, { content: 'x', topics: ['books'], source });
    assert.equal(res.statusCode, 400, JSON.stringify(source));
  }
  assert.equal(db.entries().length, 0);
});

test('when the Source insert fails the entry is rolled back too', async () => {
  const db = memoryJournalDb();
  db.failOn(/INSERT INTO journal_entry_sources/);

  const res = await silenced(() =>
    post(db, { content: 'x', topics: ['books'], source: { title: 'Meditations' } }),
  );

  assert.equal(res.statusCode, 500);
  assert.equal(db.entries().length, 0);
  assert.equal(db.sources().length, 0);
});

test("user A cannot read user B's Source through the entries list", async () => {
  const db = memoryJournalDb();
  db.seedEntry({
    userId: USER_B,
    topics: ['books'],
    source: { kind: 'book', title: 'Secret Book', author: 'B', episode: null },
  });
  db.seedEntry({ userId: USER_A, topics: ['work'] });

  const res = await list(db, USER_A);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.entries.length, 1);
  assert.doesNotMatch(JSON.stringify(res.body), /Secret Book/);
  assert.equal(res.body.entries[0].source, null);
});

test('the meditations filter still returns the Source of matching entries', async () => {
  const db = memoryJournalDb();
  db.seedEntry({
    userId: USER_A,
    topics: ['meditations', 'books'],
    source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius', episode: null },
  });
  db.seedEntry({ userId: USER_A, topics: ['work'] });

  const res = await list(db, USER_A, { topic: 'meditations' });

  assert.equal(res.body.entries.length, 1);
  assert.equal(res.body.entries[0].source.title, 'Meditations');
});

test('deleting an entry deletes its Source, and only the owner can', async () => {
  const db = memoryJournalDb();
  const created = await post(db, {
    content: 'x',
    topics: ['books'],
    source: { title: 'Meditations' },
  });
  const id = created.body.entry.id;

  const foreign = await remove(db, USER_B, id);
  assert.equal(foreign.statusCode, 404);
  assert.equal(db.sources().length, 1);

  const own = await remove(db, USER_A, id);
  assert.equal(own.statusCode, 204);
  assert.equal(db.entries().length, 0);
  assert.equal(db.sources().length, 0);
});

test('changing topics returns the entry with its Source, and not to another user', async () => {
  const db = memoryJournalDb();
  const created = await post(db, {
    content: 'x',
    topics: ['books'],
    source: { title: 'Meditations', author: 'Marcus Aurelius' },
  });
  const id = created.body.entry.id;

  const foreign = await patch(db, USER_B, id, ['work']);
  assert.equal(foreign.statusCode, 404);
  assert.doesNotMatch(JSON.stringify(foreign.body), /Meditations/);

  const own = await patch(db, USER_A, id, ['books', 'work']);
  assert.equal(own.statusCode, 200);
  assert.equal(own.body.entry.source.title, 'Meditations');
});

test('"On this day" entries come back with their Source, or null, and never another user\'s', async () => {
  const db = memoryJournalDb();
  const yearAgo = '2025-11-19T09:00:00.000Z';
  db.seedEntry({
    userId: USER_A,
    content: 'book entry',
    topics: ['books'],
    source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius', episode: null },
    createdAt: yearAgo,
  });
  db.seedEntry({
    userId: USER_A,
    content: 'podcast entry',
    topics: ['podcasts'],
    source: { kind: 'podcast', title: 'Founders', author: null, episode: '#312' },
    createdAt: '2025-11-19T10:00:00.000Z',
  });
  db.seedEntry({ userId: USER_A, content: 'plain entry', createdAt: '2025-11-19T11:00:00.000Z' });
  db.seedEntry({
    userId: USER_B,
    topics: ['books'],
    source: { kind: 'book', title: 'Secret Book', author: 'B', episode: null },
    createdAt: yearAgo,
  });

  const res = await memory(db, USER_A, new Date('2026-11-19T15:00:00.000Z'));

  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    res.body.memory.entries.map(({ content, source }) => ({ content, source })),
    [
      {
        content: 'book entry',
        source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' },
      },
      { content: 'podcast entry', source: { kind: 'podcast', show: 'Founders', episode: '#312' } },
      { content: 'plain entry', source: null },
    ],
  );
  assert.doesNotMatch(JSON.stringify(res.body), /Secret Book/);
});

const seedBookEntry = (db, userId = USER_A, topics = ['books', 'work']) =>
  db.seedEntry({
    userId,
    topics,
    source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius', episode: null },
  });

test('removing Books from an entry deletes its Source and returns source null', async () => {
  const db = memoryJournalDb();
  const id = seedBookEntry(db);

  const res = await patch(db, USER_A, id, ['work']);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.entry.topics, ['work']);
  assert.equal(res.body.entry.source, null);
  assert.equal(db.sources().length, 0);
});

test('switching Books for Podcasts deletes the Source, and so does switching back', async () => {
  const db = memoryJournalDb();
  const bookId = seedBookEntry(db, USER_A, ['books']);
  const podcastId = db.seedEntry({
    userId: USER_A,
    topics: ['podcasts'],
    source: { kind: 'podcast', title: 'Founders', author: null, episode: '#312' },
  });

  const toPodcasts = await patch(db, USER_A, bookId, ['podcasts']);
  const toBooks = await patch(db, USER_A, podcastId, ['books']);

  assert.equal(toPodcasts.body.entry.source, null);
  assert.equal(toBooks.body.entry.source, null);
  assert.equal(db.sources().length, 0);
});

test('changing other topics keeps the Source', async () => {
  const db = memoryJournalDb();
  const id = seedBookEntry(db, USER_A, ['books', 'work']);

  const res = await patch(db, USER_A, id, ['books', 'wisdom']);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.entry.source, {
    kind: 'book',
    title: 'Meditations',
    author: 'Marcus Aurelius',
  });
  assert.equal(db.sources().length, 1);
});

test('removing Books from an entry without a Source succeeds', async () => {
  const db = memoryJournalDb();
  const id = db.seedEntry({ userId: USER_A, topics: ['books'] });

  const res = await patch(db, USER_A, id, ['work']);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.entry.source, null);
});

test('when deleting the Source fails the topic change is rolled back too', async () => {
  const db = memoryJournalDb();
  const id = seedBookEntry(db, USER_A, ['books', 'work']);
  db.failOn(/DELETE FROM journal_entry_sources/);

  const res = await silenced(() => patch(db, USER_A, id, ['work']));

  assert.equal(res.statusCode, 500);
  assert.deepEqual(db.entries()[0].topics, ['books', 'work']);
  assert.equal(db.sources().length, 1);
});

test("user A cannot change B's topics or delete B's Source", async () => {
  const db = memoryJournalDb();
  const id = seedBookEntry(db, USER_B, ['books']);

  const res = await patch(db, USER_A, id, ['work']);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(db.entries()[0].topics, ['books']);
  assert.equal(db.sources().length, 1);
});
