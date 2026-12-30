import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runHandler } from '../errors/runHandler.testHelper.js';
import {
  deleteWritingIdea,
  getWritingIdeas,
  patchWritingIdea,
  postWritingIdea,
  restoreWritingIdea,
} from './writingIdeas.controller.js';
import { memoryWritingIdeasDb } from './writingIdeas.testDb.js';

const USER_A = 'a0000000-0000-4000-8000-00000000000a';
const USER_B = 'b0000000-0000-4000-8000-00000000000b';
const MISSING_ID = 'c0000000-0000-4000-8000-00000000000c';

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

const call = async (handler, { db, userId = USER_A, params = {}, body, locale = 'en' } = {}) => {
  const res = mockRes();
  await runHandler(
    handler,
    { user: { id: userId }, params, body, db, headers: { 'accept-language': locale } },
    res,
  );
  return res;
};

const create = (db, content, options = {}) =>
  call(postWritingIdea, { db, body: { content }, ...options });

const list = async (db, userId = USER_A) => {
  const res = await call(getWritingIdeas, { db, userId });
  assert.equal(res.statusCode, 200);
  return res.body.ideas;
};

test('a created idea is trimmed, returned with 201 and listed newest first', async () => {
  const db = memoryWritingIdeasDb();

  const first = await create(db, '  The talk with Marta about moving  ');
  assert.equal(first.statusCode, 201);
  assert.equal(first.body.idea.content, 'The talk with Marta about moving');
  assert.deepEqual(Object.keys(first.body.idea).sort(), ['content', 'createdAt', 'id', 'updatedAt']);

  await create(db, 'What Seneca says about time');

  assert.deepEqual(
    (await list(db)).map((idea) => idea.content),
    ['What Seneca says about time', 'The talk with Marta about moving'],
  );
});

test('a user with no ideas gets an empty list', async () => {
  assert.deepEqual(await list(memoryWritingIdeasDb()), []);
});

test('empty, blank and 281-character ideas are refused with 400; 280 characters is accepted', async () => {
  const db = memoryWritingIdeasDb();

  for (const content of ['', '   \n  ', undefined, 42, 'x'.repeat(281)]) {
    const res = await create(db, content);
    assert.equal(res.statusCode, 400, `content ${JSON.stringify(content)}`);
    assert.ok(res.body.message);
  }
  assert.match((await create(db, 'x'.repeat(281))).body.message, /280/);

  const ok = await create(db, `  ${'x'.repeat(280)}  `);
  assert.equal(ok.statusCode, 201);
  assert.equal((await list(db)).length, 1);
});

test('280 emoji count as 280 characters, like the database does', async () => {
  const db = memoryWritingIdeasDb();
  const res = await create(db, '💡'.repeat(280));
  assert.equal(res.statusCode, 201);
});

test('the 21st idea is refused with a localised message carrying the cap, and works again after a delete', async () => {
  const db = memoryWritingIdeasDb();
  for (let i = 1; i <= 20; i += 1) {
    assert.equal((await create(db, `idea ${i}`)).statusCode, 201);
  }

  const refused = await create(db, 'one too many');
  assert.equal(refused.statusCode, 400);
  assert.match(refused.body.message, /20/);

  const refusedEs = await create(db, 'una de más', { locale: 'es' });
  assert.equal(refusedEs.statusCode, 400);
  assert.equal(
    refusedEs.body.message,
    'Tienes 20 ideas. Escribe o borra alguna para guardar más.',
  );
  assert.notEqual(refusedEs.body.message, refused.body.message);
  assert.equal((await list(db)).length, 20);

  const [newest] = await list(db);
  const deleted = await call(deleteWritingIdea, { db, params: { id: newest.id } });
  assert.equal(deleted.statusCode, 200);

  assert.equal((await create(db, 'room again')).statusCode, 201);
});

test('the cap is per account: another user can still save at the cap', async () => {
  const db = memoryWritingIdeasDb();
  for (let i = 1; i <= 20; i += 1) await create(db, `idea ${i}`);

  const res = await create(db, 'my first idea', { userId: USER_B });
  assert.equal(res.statusCode, 201);
});

test('deleting an idea removes it from the list; deleting it again is 404', async () => {
  const db = memoryWritingIdeasDb();
  const keep = await create(db, 'keep me');
  const drop = await create(db, 'drop me');

  const res = await call(deleteWritingIdea, { db, params: { id: drop.body.idea.id } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual((await list(db)).map((idea) => idea.id), [keep.body.idea.id]);

  const again = await call(deleteWritingIdea, { db, params: { id: drop.body.idea.id } });
  assert.equal(again.statusCode, 404);
});

for (const [label, id] of [
  ['a missing id', MISSING_ID],
  ['a malformed id', 'not-a-uuid'],
]) {
  test(`deleting ${label} is 404`, async () => {
    const res = await call(deleteWritingIdea, { db: memoryWritingIdeasDb(), params: { id } });
    assert.equal(res.statusCode, 404);
    assert.ok(res.body.message);
  });
}

// ---- cross-user ----

test("user A cannot read user B's ideas", async () => {
  const db = memoryWritingIdeasDb();
  await create(db, "B's private thought", { userId: USER_B });

  assert.deepEqual(await list(db, USER_A), []);
});

test("user A gets 404 deleting user B's idea, and B's idea stays", async () => {
  const db = memoryWritingIdeasDb();
  const theirs = await create(db, "B's private thought", { userId: USER_B });

  const res = await call(deleteWritingIdea, {
    db,
    userId: USER_A,
    params: { id: theirs.body.idea.id },
  });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(
    (await list(db, USER_B)).map((idea) => idea.content),
    ["B's private thought"],
  );
});

// ---- failures ----

test('a database failure answers 500 without leaking the error', async () => {
  const db = memoryWritingIdeasDb({ fail: true });
  const originalError = console.error;
  console.error = () => {};
  try {
    for (const res of [
      await call(getWritingIdeas, { db }),
      await create(db, 'an idea'),
      await call(deleteWritingIdea, { db, params: { id: MISSING_ID } }),
    ]) {
      assert.equal(res.statusCode, 500);
      assert.doesNotMatch(res.body.message, /secret-host/);
    }
  } finally {
    console.error = originalError;
  }
});

// ---- restore (undo of a delete) ----

const remove = (db, idea, options = {}) =>
  call(deleteWritingIdea, { db, params: { id: idea.id }, ...options });

/** Undo as the client does it: sends back the idea that the delete answered with. */
const restore = (db, idea, options = {}) =>
  call(restoreWritingIdea, {
    db,
    params: { id: idea.id },
    body: { content: idea.content, createdAt: idea.createdAt },
    ...options,
  });

const identity = ({ id, content, createdAt }) => ({ id, content, createdAt });

test('once deleted, no copy of the text stays stored, with no further request from the user', async () => {
  const db = memoryWritingIdeasDb();
  const kept = (await create(db, 'a thought I keep')).body.idea;
  const idea = (await create(db, 'a thought I regret')).body.idea;

  await remove(db, idea);

  assert.ok(!db.dump().includes('a thought I regret'));
  assert.ok(!db.dump().includes(idea.id));
  assert.deepEqual(await list(db), [kept]);
});

test('a delete answers with the idea as stored, so Undo brings back wording saved on another device', async () => {
  const db = memoryWritingIdeasDb();
  const stale = (await create(db, 'old wording')).body.idea;
  await reword(db, stale.id, 'wording from my phone');

  const res = await remove(db, stale);

  assert.deepEqual(identity(res.body.idea), { ...identity(stale), content: 'wording from my phone' });
});

test('an undone delete brings the idea back with its id, text and old position', async () => {
  const db = memoryWritingIdeasDb();
  await create(db, 'oldest');
  const middle = (await create(db, 'middle')).body.idea;
  await create(db, 'newest');

  const deleted = (await remove(db, middle)).body.idea;
  assert.deepEqual((await list(db)).map((idea) => idea.content), ['newest', 'oldest']);

  const res = await restore(db, deleted);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(identity(res.body.idea), identity(middle));
  assert.deepEqual(
    (await list(db)).map((idea) => idea.content),
    ['newest', 'middle', 'oldest'],
  );
});

test('a restore validates its body like any other user input', async () => {
  const db = memoryWritingIdeasDb();
  const idea = { id: MISSING_ID, content: 'fine', createdAt: '2026-12-01T09:00:00.000Z' };

  assert.equal((await restore(db, idea, { body: undefined })).statusCode, 400);
  for (const content of ['', '   ', undefined, 42, 'x'.repeat(281)]) {
    const res = await restore(db, { ...idea, content });
    assert.equal(res.statusCode, 400, `content ${JSON.stringify(content)}`);
    assert.ok(res.body.message);
  }
  for (const createdAt of [undefined, null, 0, '', 'yesterday', '2026-13-01T00:00:00.000Z', '+275760-01-01T00:00:00.000Z']) {
    const res = await restore(db, { ...idea, createdAt });
    assert.equal(res.statusCode, 400, `createdAt ${JSON.stringify(createdAt)}`);
    assert.ok(res.body.message);
  }
  assert.deepEqual(await list(db), []);
});

test('a restore cannot date an idea in the future to pin it above newer ones', async () => {
  const db = memoryWritingIdeasDb();
  await restore(db, { id: MISSING_ID, content: 'pinned?', createdAt: '2999-01-01T00:00:00.000Z' });
  await create(db, 'saved later');

  assert.deepEqual((await list(db)).map((idea) => idea.content), ['saved later', 'pinned?']);
});

test('restoring a live or malformed id is 404 and changes nothing', async () => {
  const db = memoryWritingIdeasDb();
  const live = (await create(db, 'still here')).body.idea;

  for (const id of [live.id, 'not-a-uuid']) {
    const res = await restore(db, { ...live, id, content: 'overwritten' });
    assert.equal(res.statusCode, 404, id);
  }
  assert.deepEqual(await list(db), [live]);
});

test('a restore that would make a 21st idea is refused with the cap message, and works once there is room', async () => {
  const db = memoryWritingIdeasDb();
  for (let i = 1; i <= 20; i += 1) await create(db, `idea ${i}`);
  const [newest] = await list(db);
  await remove(db, newest);
  await create(db, 'saved in the meantime');

  const res = await restore(db, newest, { locale: 'es' });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'writing_ideas_full');
  assert.equal(res.body.message, 'Tienes 20 ideas. Escribe o borra alguna para guardar más.');
  assert.equal((await list(db)).length, 20);
  assert.ok(!(await list(db)).some((idea) => idea.id === newest.id));

  await remove(db, (await list(db))[0]);
  assert.equal((await restore(db, newest)).statusCode, 200);
});

test('a deleted idea cannot be reworded', async () => {
  const db = memoryWritingIdeasDb();
  const idea = (await create(db, 'gone')).body.idea;
  await remove(db, idea);

  const res = await reword(db, idea.id, 'new words');

  assert.equal(res.statusCode, 404);
  assert.deepEqual(await list(db), []);
});

test("user A gets 404 restoring over user B's idea, and B's idea is unchanged", async () => {
  const db = memoryWritingIdeasDb();
  const theirs = (await create(db, "B's private thought", { userId: USER_B })).body.idea;

  const res = await restore(db, { ...theirs, content: 'taken by A' }, { userId: USER_A });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(await list(db, USER_A), []);
  assert.deepEqual(await list(db, USER_B), [theirs]);
});

test("user A cannot get user B's deleted idea back: nothing of B's is stored to return", async () => {
  const db = memoryWritingIdeasDb();
  const theirs = (await create(db, "B's private thought", { userId: USER_B })).body.idea;
  await remove(db, theirs, { userId: USER_B });

  const res = await call(restoreWritingIdea, { db, userId: USER_A, params: { id: theirs.id } });

  assert.equal(res.statusCode, 400);
  assert.doesNotMatch(JSON.stringify(res.body), /private thought/);
  assert.deepEqual(await list(db, USER_A), []);
  assert.equal((await restore(db, theirs, { userId: USER_B })).statusCode, 200);
  assert.deepEqual((await list(db, USER_B)).map(identity), [identity(theirs)]);
});

test('a database failure during restore answers 500 without leaking the error', async () => {
  const db = memoryWritingIdeasDb({ fail: true });
  const originalError = console.error;
  console.error = () => {};
  try {
    const res = await restore(db, {
      id: MISSING_ID,
      content: 'an idea',
      createdAt: '2026-12-01T09:00:00.000Z',
    });
    assert.equal(res.statusCode, 500);
    assert.doesNotMatch(res.body.message, /secret-host/);
  } finally {
    console.error = originalError;
  }
});

// ---- rewording (PATCH /me/writing-ideas/:id) ----

const reword = (db, id, content, options = {}) =>
  call(patchWritingIdea, { db, params: { id }, body: { content }, ...options });

test('rewording an idea trims it, answers 200 and keeps its place in the list', async () => {
  const db = memoryWritingIdeasDb();
  const older = await create(db, 'first draft of a thought');
  await create(db, 'a newer idea');

  const res = await reword(db, older.body.idea.id, '  a sharper thought  ');

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.idea.id, older.body.idea.id);
  assert.equal(res.body.idea.content, 'a sharper thought');
  assert.equal(res.body.idea.createdAt, older.body.idea.createdAt);
  assert.ok(res.body.idea.updatedAt > older.body.idea.updatedAt);
  assert.deepEqual(
    (await list(db)).map((idea) => idea.content),
    ['a newer idea', 'a sharper thought'],
  );
});

test('rewording to empty, blank or 281 characters is 400 and leaves the idea as it was; 280 is accepted', async () => {
  const db = memoryWritingIdeasDb();
  const idea = await create(db, 'original wording');

  for (const content of ['', '   ', undefined, 42, 'x'.repeat(281)]) {
    const res = await reword(db, idea.body.idea.id, content);
    assert.equal(res.statusCode, 400, `content ${JSON.stringify(content)}`);
    assert.ok(res.body.message);
  }
  assert.deepEqual((await list(db)).map((i) => i.content), ['original wording']);

  const ok = await reword(db, idea.body.idea.id, 'x'.repeat(280));
  assert.equal(ok.statusCode, 200);
});

for (const [label, id] of [
  ['a missing id', MISSING_ID],
  ['a malformed id', 'not-a-uuid'],
]) {
  test(`rewording ${label} is 404`, async () => {
    const res = await reword(memoryWritingIdeasDb(), id, 'new words');
    assert.equal(res.statusCode, 404);
    assert.ok(res.body.message);
  });
}

test("user A gets 404 rewording user B's idea, and B's idea is unchanged", async () => {
  const db = memoryWritingIdeasDb();
  const theirs = await create(db, "B's private thought", { userId: USER_B });

  const res = await reword(db, theirs.body.idea.id, 'overwritten by A', { userId: USER_A });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(await list(db, USER_B), [theirs.body.idea]);
});

test('a database failure while rewording answers 500 without leaking the error', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const res = await reword(memoryWritingIdeasDb({ fail: true }), MISSING_ID, 'new words');
    assert.equal(res.statusCode, 500);
    assert.doesNotMatch(res.body.message, /secret-host/);
  } finally {
    console.error = originalError;
  }
});
