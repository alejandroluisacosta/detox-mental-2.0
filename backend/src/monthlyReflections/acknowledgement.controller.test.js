import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrentMonthlyReflection,
  getMonthlyReflectionAcknowledgement,
  postMonthlyReflectionAcknowledgement,
} from './monthlyReflections.controller.js';
import { memoryCompassDb } from '../compass/compass.testDb.js';

const USER_A = 'a0000000-0000-4000-8000-00000000000a';
const USER_B = 'b0000000-0000-4000-8000-00000000000b';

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
  };
  return res;
};

const call = async (handler, db, userId) => {
  const res = mockRes();
  await handler({ user: { id: userId }, db, headers: { 'accept-language': 'en' } }, res);
  return res;
};

test('a user who never acknowledged the not-therapy notice reads it as not acknowledged', async () => {
  const db = memoryCompassDb();
  const res = await call(getMonthlyReflectionAcknowledgement, db, USER_A);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.acknowledged, false);
});

test('acknowledging is remembered on the server for later reads', async () => {
  const db = memoryCompassDb();
  const post = await call(postMonthlyReflectionAcknowledgement, db, USER_A);
  assert.equal(post.statusCode, 200);
  assert.equal(post.body.acknowledged, true);

  const read = await call(getMonthlyReflectionAcknowledgement, db, USER_A);
  assert.equal(read.body.acknowledged, true);
});

test('acknowledging twice succeeds and keeps the first acknowledgement time', async () => {
  let now = new Date('2026-12-01T10:00:00Z');
  const db = memoryCompassDb({ clock: () => now });
  const first = await call(postMonthlyReflectionAcknowledgement, db, USER_A);
  now = new Date('2026-12-20T10:00:00Z');
  const second = await call(postMonthlyReflectionAcknowledgement, db, USER_A);
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.acknowledged, true);
  assert.equal(second.body.acknowledgedAt, first.body.acknowledgedAt);
  assert.equal(new Date(second.body.acknowledgedAt).toISOString(), '2026-12-01T10:00:00.000Z');
});

test("one user's acknowledgement never acknowledges another user", async () => {
  const db = memoryCompassDb();
  await call(postMonthlyReflectionAcknowledgement, db, USER_A);
  const other = await call(getMonthlyReflectionAcknowledgement, db, USER_B);
  assert.equal(other.body.acknowledged, false);
});

test('GET current carries the acknowledgement state of the requesting user only', async () => {
  const db = memoryCompassDb();

  const before = await call(getCurrentMonthlyReflection, db, USER_A);
  assert.equal(before.statusCode, 200);
  assert.equal(before.body.acknowledged, false);

  await call(postMonthlyReflectionAcknowledgement, db, USER_A);
  const after = await call(getCurrentMonthlyReflection, db, USER_A);
  const other = await call(getCurrentMonthlyReflection, db, USER_B);
  assert.equal(after.body.acknowledged, true);
  assert.equal(other.body.acknowledged, false);
});

test('a database failure answers 500 instead of claiming an acknowledgement state', async () => {
  const failing = { query: async () => { throw new Error('down'); } };
  const origError = console.error;
  console.error = () => {};
  try {
    const read = await call(getMonthlyReflectionAcknowledgement, failing, USER_A);
    const write = await call(postMonthlyReflectionAcknowledgement, failing, USER_A);
    assert.equal(read.statusCode, 500);
    assert.equal(write.statusCode, 500);
    assert.equal(read.body.acknowledged, undefined);
  } finally {
    console.error = origError;
  }
});
