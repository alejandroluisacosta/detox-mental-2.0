import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCustomTopics, removeCustomTopic } from './journalTopics.controller.js';
import { runHandler } from '../errors/runHandler.testHelper.js';
import { memoryJournalDb } from '../journalEntries/journalEntries.testDb.js';

const USER_A = 'user-a';
const USER_B = 'user-b';

const mockRes = () => {
  const res = {
    statusCode: null,
    body: null,
    ended: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
};

const request = (userId, db, params = {}) => ({
  user: { id: userId },
  db,
  params,
  headers: { 'accept-language': 'en' },
});

const topicId = (userId, name) => `topic-${userId}-${name}`;

const setup = () => {
  const db = memoryJournalDb({
    customTopics: { [USER_A]: ['Family', 'Gym'], [USER_B]: ['Family'] },
  });
  db.seedEntry({ id: 'a1', userId: USER_A, topics: ['Family', 'work'] });
  db.seedEntry({ id: 'a2', userId: USER_A, topics: ['Gym', 'Family', 'reflection'] });
  db.seedEntry({ id: 'a3', userId: USER_A, topics: ['Gym'] });
  db.seedEntry({ id: 'b1', userId: USER_B, topics: ['Family'] });
  return db;
};

const topicsOf = (db, id) => db.entries().find((e) => e.id === id).topics;

test('deleting a custom topic removes it from that user\'s entries and keeps the entries', async () => {
  const db = setup();
  const res = mockRes();

  await runHandler(removeCustomTopic, request(USER_A, db, { id: topicId(USER_A, 'Family') }), res);

  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
  assert.deepEqual(
    db.topics().map((t) => [t.user_id, t.name]),
    [
      [USER_A, 'Gym'],
      [USER_B, 'Family'],
    ],
  );
  assert.equal(db.entries().filter((e) => e.user_id === USER_A).length, 3);
  assert.deepEqual(topicsOf(db, 'a1'), ['work']);
  assert.deepEqual(topicsOf(db, 'a2'), ['Gym', 'reflection']);
  assert.deepEqual(topicsOf(db, 'a3'), ['Gym']);
});

test('deleting a custom topic leaves another user\'s topic of the same name and their entries', async () => {
  const db = setup();

  await runHandler(removeCustomTopic, request(USER_A, db, { id: topicId(USER_A, 'Family') }), mockRes());

  assert.ok(db.topics().some((t) => t.user_id === USER_B && t.name === 'Family'));
  assert.deepEqual(topicsOf(db, 'b1'), ['Family']);
});

test('a user cannot delete another user\'s custom topic', async () => {
  const db = setup();
  const before = { topics: db.topics(), entries: db.entries() };
  const res = mockRes();

  await runHandler(removeCustomTopic, request(USER_A, db, { id: topicId(USER_B, 'Family') }), res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(db.topics(), before.topics);
  assert.deepEqual(db.entries(), before.entries);
});

test('deleting an unknown topic id returns 404', async () => {
  const db = setup();
  const res = mockRes();

  await runHandler(removeCustomTopic, request(USER_A, db, { id: 'work' }), res);

  assert.equal(res.statusCode, 404);
  assert.equal(db.topics().length, 3);
});

test('a failing entry update rolls back the topic deletion', async () => {
  const db = setup();
  db.failOn(/^UPDATE journal_entries/);
  const res = mockRes();
  const consoleError = console.error;
  console.error = () => {};
  try {
    await runHandler(removeCustomTopic, request(USER_A, db, { id: topicId(USER_A, 'Family') }), res);
  } finally {
    console.error = consoleError;
  }

  assert.equal(res.statusCode, 500);
  assert.ok(db.topics().some((t) => t.id === topicId(USER_A, 'Family')));
  assert.deepEqual(topicsOf(db, 'a1'), ['Family', 'work']);
});

test('listing custom topics reports how many of the user\'s entries carry each one', async () => {
  const db = setup();
  const res = mockRes();

  await runHandler(getCustomTopics, request(USER_A, db), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    res.body.topics.map((t) => [t.name, t.entryCount]),
    [
      ['Family', 2],
      ['Gym', 2],
    ],
  );
});

test('a custom topic with no tagged entries reports a count of zero', async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Empty'] } });
  const res = mockRes();

  await runHandler(getCustomTopics, request(USER_A, db), res);

  assert.deepEqual(res.body.topics.map((t) => [t.name, t.entryCount]), [['Empty', 0]]);
});
