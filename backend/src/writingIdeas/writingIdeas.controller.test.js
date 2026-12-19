import { test } from 'node:test';
import assert from 'node:assert/strict';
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
  await handler(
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
  assert.equal(deleted.statusCode, 204);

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
  assert.equal(res.statusCode, 204);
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

const restore = (db, id, options = {}) =>
  call(restoreWritingIdea, { db, params: { id }, ...options });

/** A clock the test moves by hand, so the undo window can be crossed. */
const manualClock = () => {
  let ms = Date.parse('2026-12-01T09:00:00.000Z');
  return {
    now: () => new Date(ms),
    advance: (seconds) => {
      ms += seconds * 1000;
    },
  };
};

test('a deleted idea is restored as it was, back in its old position', async () => {
  const db = memoryWritingIdeasDb();
  await create(db, 'oldest');
  const middle = (await create(db, 'middle')).body.idea;
  await create(db, 'newest');

  assert.equal((await remove(db, middle)).statusCode, 204);
  assert.deepEqual((await list(db)).map((idea) => idea.content), ['newest', 'oldest']);

  const res = await restore(db, middle.id);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.idea, middle);
  assert.deepEqual(
    (await list(db)).map((idea) => idea.content),
    ['newest', 'middle', 'oldest'],
  );
});

test('a restore ignores any body: it cannot change the content or backdate the idea', async () => {
  const db = memoryWritingIdeasDb();
  const idea = (await create(db, 'what I wrote')).body.idea;
  await remove(db, idea);

  const res = await restore(db, idea.id, {
    body: { content: 'forged', createdAt: '2020-01-01T00:00:00.000Z' },
  });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(await list(db), [idea]);
});

test('an unknown, a live, a malformed and an already restored id all answer the same 404', async () => {
  const db = memoryWritingIdeasDb();
  const live = (await create(db, 'still here')).body.idea;
  const deleted = (await create(db, 'brought back')).body.idea;
  await remove(db, deleted);
  await restore(db, deleted.id);
  const before = await list(db);

  const answers = [];
  for (const id of [MISSING_ID, live.id, 'not-a-uuid', deleted.id]) {
    const res = await restore(db, id);
    assert.equal(res.statusCode, 404, id);
    answers.push(res.body);
  }
  assert.ok(answers.every((body) => JSON.stringify(body) === JSON.stringify(answers[0])));
  assert.deepEqual(await list(db), before);
});

test('a deleted idea can be restored within a minute, but not after', async () => {
  const clock = manualClock();
  const db = memoryWritingIdeasDb({ clock: clock.now });
  const quick = (await create(db, 'undone quickly')).body.idea;
  const late = (await create(db, 'undone too late')).body.idea;

  await remove(db, quick);
  await remove(db, late);
  clock.advance(50);
  assert.equal((await restore(db, quick.id)).statusCode, 200);

  clock.advance(20);
  assert.equal((await restore(db, late.id)).statusCode, 404);
  assert.deepEqual((await list(db)).map((idea) => idea.id), [quick.id]);
});

test('a deleted idea is purged once the undo window has passed and the user saves or deletes again', async () => {
  const clock = manualClock();
  const db = memoryWritingIdeasDb({ clock: clock.now });
  const viaCreate = (await create(db, 'purged on create')).body.idea;
  const viaDelete = (await create(db, 'purged on delete')).body.idea;
  const other = (await create(db, 'another one')).body.idea;
  const theirs = (await create(db, "B's deleted idea", { userId: USER_B })).body.idea;
  await remove(db, viaCreate);
  await remove(db, theirs, { userId: USER_B });

  clock.advance(120);
  await create(db, 'a new idea');
  assert.ok(!db.storedIds().includes(viaCreate.id));
  // Only the acting user's rows are purged.
  assert.ok(db.storedIds().includes(theirs.id));

  await remove(db, viaDelete);
  clock.advance(120);
  await remove(db, other);
  assert.ok(!db.storedIds().includes(viaDelete.id));
});

test('a restore that would make a 21st idea is refused with the cap message and the idea stays deleted', async () => {
  const db = memoryWritingIdeasDb();
  for (let i = 1; i <= 20; i += 1) await create(db, `idea ${i}`);
  const [newest] = await list(db);
  await remove(db, newest);
  await create(db, 'saved in the meantime');

  const res = await restore(db, newest.id, { locale: 'es' });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'writing_ideas_full');
  assert.equal(res.body.message, 'Tienes 20 ideas. Escribe o borra alguna para guardar más.');
  assert.equal((await list(db)).length, 20);
  assert.ok(!(await list(db)).some((idea) => idea.id === newest.id));

  await remove(db, (await list(db))[0]);
  assert.equal((await restore(db, newest.id)).statusCode, 200);
});

test('a deleted idea cannot be reworded', async () => {
  const db = memoryWritingIdeasDb();
  const idea = (await create(db, 'gone')).body.idea;
  await remove(db, idea);

  const res = await call(patchWritingIdea, {
    db,
    params: { id: idea.id },
    body: { content: 'new words' },
  });

  assert.equal(res.statusCode, 404);
  await restore(db, idea.id);
  assert.deepEqual(await list(db), [idea]);
});

test("user A gets the same 404 restoring user B's deleted idea, and B can still restore it", async () => {
  const db = memoryWritingIdeasDb();
  const theirs = (await create(db, "B's private thought", { userId: USER_B })).body.idea;
  await remove(db, theirs, { userId: USER_B });

  const res = await restore(db, theirs.id, { userId: USER_A });
  const unknown = await restore(db, MISSING_ID, { userId: USER_A });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, unknown.body);
  assert.deepEqual(await list(db, USER_A), []);
  assert.equal((await restore(db, theirs.id, { userId: USER_B })).statusCode, 200);
  assert.deepEqual(await list(db, USER_B), [theirs]);
});

test('a database failure during restore answers 500 without leaking the error', async () => {
  const db = memoryWritingIdeasDb({ fail: true });
  const originalError = console.error;
  console.error = () => {};
  try {
    const res = await restore(db, MISSING_ID);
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
