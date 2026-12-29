import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patchCustomTopic } from './journalTopics.controller.js';
import {
  getJournalThreads,
  patchJournalThread,
  postJournalThread,
  postJournalThreadStep,
} from '../journalThreads/journalThreads.controller.js';
import { memoryJournalDb } from '../journalEntries/journalEntries.testDb.js';

const USER_A = 'user-a';
const USER_B = 'user-b';

const call = async (handler, db, { userId = USER_A, ...req }) => {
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
  };
  await handler(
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
