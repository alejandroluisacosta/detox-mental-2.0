import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCustomTopics, patchCustomTopic, removeCustomTopic } from './journalTopics.controller.js';
import {
  getJournalThreads,
  patchJournalThread,
  postJournalThread,
  postJournalThreadStep,
} from '../journalThreads/journalThreads.controller.js';
import { runHandler } from '../errors/runHandler.testHelper.js';
import { memoryJournalDb } from '../journalEntries/journalEntries.testDb.js';

const USER_A = 'user-a';
const USER_B = 'user-b';

const call = async (handler, db, { userId = USER_A, ...req }) => {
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
  await runHandler(
    handler,
    { headers: { 'accept-language': 'en' }, query: {}, user: { id: userId }, db, ...req },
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

const startThread = async (db, userId, topics) => {
  const entryId = db.seedEntry({ userId, topics });
  const res = await call(postJournalThread, db, { userId, body: { entryId, name: 'An idea' } });
  return res.body.thread.id;
};

const topicIdOf = (db, userId, name) =>
  db.customTopics().find((topic) => topic.user_id === userId && topic.name === name).id;

const rename = (db, id, name, userId = USER_A) =>
  call(patchCustomTopic, db, { userId, params: { id }, body: { name } });

const listThreads = async (db, userId = USER_A) =>
  (await call(getJournalThreads, db, { userId })).body.threads;

test('renaming a Custom Topic renames it on threads, their Steps and later Steps', async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'] } });
  const threadId = await startThread(db, USER_A, ['work', 'Family']);
  await startThread(db, USER_A, ['wisdom']);

  const res = await rename(db, topicIdOf(db, USER_A, 'Family'), 'Home');

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.topic.name, 'Home');
  const threads = await listThreads(db);
  const renamed = threads.find((thread) => thread.id === threadId);
  assert.deepEqual(renamed.topics, ['work', 'Home']);
  assert.deepEqual(renamed.steps[0].topics, ['work', 'Home']);
  assert.deepEqual(threads.find((thread) => thread.id !== threadId).topics, ['wisdom']);

  const step = await call(postJournalThreadStep, db, {
    params: { id: threadId },
    body: { content: 'Next' },
  });
  assert.deepEqual(step.body.entry.topics, ['work', 'Home']);

  const retagged = await call(patchJournalThread, db, {
    params: { id: threadId },
    body: { topics: [...renamed.topics, 'wisdom'] },
  });
  assert.equal(retagged.statusCode, 200);
});

test("renaming a Custom Topic leaves another user's topic, threads and entries of the same name alone", async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'], [USER_B]: ['Family'] } });
  await startThread(db, USER_A, ['Family']);
  await startThread(db, USER_B, ['Family']);

  await rename(db, topicIdOf(db, USER_A, 'Family'), 'Home');

  const [theirs] = await listThreads(db, USER_B);
  assert.deepEqual(theirs.topics, ['Family']);
  assert.deepEqual(theirs.steps[0].topics, ['Family']);
  assert.ok(topicIdOf(db, USER_B, 'Family'));
});

test("user A cannot rename user B's Custom Topic", async () => {
  const db = memoryJournalDb({ customTopics: { [USER_B]: ['Family'] } });
  await startThread(db, USER_B, ['Family']);

  const res = await rename(db, topicIdOf(db, USER_B, 'Family'), 'Home');

  assert.equal(res.statusCode, 404);
  assert.ok(topicIdOf(db, USER_B, 'Family'));
  const [theirs] = await listThreads(db, USER_B);
  assert.deepEqual(theirs.topics, ['Family']);
});

test('when any write fails, the topic, its threads and its entries keep the old name', async () => {
  for (const write of [/^UPDATE journal_threads SET topics/, /^UPDATE journal_entries SET topics/]) {
    const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'] } });
    await startThread(db, USER_A, ['Family']);
    db.failOn(write);

    const res = await silenced(() => rename(db, topicIdOf(db, USER_A, 'Family'), 'Home'));

    assert.equal(res.statusCode, 500, String(write));
    assert.ok(topicIdOf(db, USER_A, 'Family'));
    assert.deepEqual(db.threads()[0].topics, ['Family']);
    assert.deepEqual(db.entries()[0].topics, ['Family']);
  }
});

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

  const res = await call(removeCustomTopic, db, { params: { id: topicIdOf(db, USER_A, 'Family') } });

  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
  assert.deepEqual(
    db.customTopics().map((t) => [t.user_id, t.name]),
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

  await call(removeCustomTopic, db, { params: { id: topicIdOf(db, USER_A, 'Family') } });

  assert.ok(db.customTopics().some((t) => t.user_id === USER_B && t.name === 'Family'));
  assert.deepEqual(topicsOf(db, 'b1'), ['Family']);
});

test('a user cannot delete another user\'s custom topic', async () => {
  const db = setup();
  const before = { topics: db.customTopics(), entries: db.entries() };

  const res = await call(removeCustomTopic, db, { params: { id: topicIdOf(db, USER_B, 'Family') } });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(db.customTopics(), before.topics);
  assert.deepEqual(db.entries(), before.entries);
});

test('deleting an unknown topic id returns 404', async () => {
  const db = setup();

  for (const id of ['work', 'a0000000-0000-4000-8000-00000000000a']) {
    const res = await call(removeCustomTopic, db, { params: { id } });
    assert.equal(res.statusCode, 404, id);
  }

  assert.equal(db.customTopics().length, 3);
});

test('deleting a custom topic removes it from threads, their Steps and later Steps', async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family', 'Gym'] } });
  const threadId = await startThread(db, USER_A, ['work', 'Family']);
  const onlyFamilyId = await startThread(db, USER_A, ['Family']);
  const unrelatedId = await startThread(db, USER_A, ['Gym']);

  const res = await call(removeCustomTopic, db, { params: { id: topicIdOf(db, USER_A, 'Family') } });

  assert.equal(res.statusCode, 204);
  const threads = await listThreads(db);
  const topicsById = Object.fromEntries(threads.map((thread) => [thread.id, thread.topics]));
  assert.deepEqual(topicsById, {
    [threadId]: ['work'],
    [onlyFamilyId]: [],
    [unrelatedId]: ['Gym'],
  });
  for (const thread of threads) assert.deepEqual(thread.steps[0].topics, thread.topics);

  const step = await call(postJournalThreadStep, db, {
    params: { id: onlyFamilyId },
    body: { content: 'Next' },
  });
  assert.equal(step.statusCode, 201);
  assert.deepEqual(step.body.entry.topics, []);

  const retagged = await call(patchJournalThread, db, {
    params: { id: threadId },
    body: { topics: [...topicsById[threadId], 'wisdom'] },
  });
  assert.equal(retagged.statusCode, 200);
});

test("deleting a custom topic leaves another user's threads of the same topic name alone", async () => {
  const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'], [USER_B]: ['Family'] } });
  await startThread(db, USER_A, ['Family']);
  await startThread(db, USER_B, ['Family']);

  const refused = await call(removeCustomTopic, db, {
    params: { id: topicIdOf(db, USER_B, 'Family') },
  });
  assert.equal(refused.statusCode, 404);
  await call(removeCustomTopic, db, { params: { id: topicIdOf(db, USER_A, 'Family') } });

  const [mine] = await listThreads(db);
  assert.deepEqual(mine.topics, []);
  const [theirs] = await listThreads(db, USER_B);
  assert.deepEqual(theirs.topics, ['Family']);
  assert.deepEqual(theirs.steps[0].topics, ['Family']);
});

test('when any write fails, a deleted topic stays, along with its threads and entries', async () => {
  for (const write of [/^UPDATE journal_threads SET topics/, /^UPDATE journal_entries SET topics/]) {
    const db = memoryJournalDb({ customTopics: { [USER_A]: ['Family'] } });
    await startThread(db, USER_A, ['Family', 'work']);
    const id = topicIdOf(db, USER_A, 'Family');
    db.failOn(write);

    const res = await silenced(() => call(removeCustomTopic, db, { params: { id } }));

    assert.equal(res.statusCode, 500, String(write));
    assert.ok(db.customTopics().some((topic) => topic.id === id));
    assert.deepEqual(db.threads()[0].topics, ['Family', 'work']);
    assert.deepEqual(db.entries()[0].topics, ['Family', 'work']);
  }
});

test('a failing entry update rolls back the topic deletion', async () => {
  const db = setup();
  db.failOn(/^UPDATE journal_entries/);
  const id = topicIdOf(db, USER_A, 'Family');

  const res = await silenced(() => call(removeCustomTopic, db, { params: { id } }));

  assert.equal(res.statusCode, 500);
  assert.ok(db.customTopics().some((t) => t.id === id));
  assert.deepEqual(topicsOf(db, 'a1'), ['Family', 'work']);
});

test('listing custom topics reports how many of the user\'s entries carry each one', async () => {
  const db = setup();

  const res = await call(getCustomTopics, db, {});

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

  const res = await call(getCustomTopics, db, {});

  assert.deepEqual(res.body.topics.map((t) => [t.name, t.entryCount]), [['Empty', 0]]);
});
