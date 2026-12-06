import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { getCurrentMonthlyReflectionFacts } from './monthlyReflections.controller.js';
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

const getFacts = async (db, { userId = USER_A, now }) => {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const res = mockRes();
  await getCurrentMonthlyReflectionFacts(
    { user: { id: userId }, db, headers: { 'accept-language': 'en' } },
    res,
  );
  mock.timers.reset();
  return res;
};

afterEach(() => mock.timers.reset());

const seed = (db, isoInstant, { userId = USER_A, content = 'An entry.' } = {}) =>
  db.seedEntry({ userId, content, createdAt: new Date(isoInstant) });

// Madrid is UTC+1 in November and December.
test('counts the open month in Madrid time, with the days written, the previous month and the longest gap', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-10-31T22:30:00Z'); // 31 Oct 23:30 Madrid: previous month
  seed(db, '2026-10-31T23:30:00Z'); // 1 Nov 00:30 Madrid
  seed(db, '2026-11-03T09:00:00Z');
  seed(db, '2026-11-03T20:00:00Z'); // same day twice
  seed(db, '2026-11-07T09:00:00Z');
  seed(db, '2026-11-20T09:00:00Z');
  seed(db, '2026-11-30T22:30:00Z'); // 30 Nov 23:30 Madrid
  seed(db, '2026-11-30T23:30:00Z'); // 1 Dec 00:30 Madrid: next month

  const res = await getFacts(db, { now: '2026-11-30T23:00:00Z' });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.month, '2026-11');
  assert.deepEqual(res.body.facts.count, {
    entryCount: 6,
    daysWritten: [1, 3, 7, 20, 30],
    previousMonthCount: 1,
    longestGap: 12,
  });
});

test('the open month stays the previous one through the 24th and switches on the 25th, Madrid time', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-10T09:00:00Z');
  seed(db, '2026-12-02T09:00:00Z');

  const lastDay = await getFacts(db, { now: '2026-12-24T22:30:00Z' }); // 24 Dec 23:30 Madrid
  assert.equal(lastDay.body.month, '2026-11');
  assert.equal(lastDay.body.facts.count.entryCount, 1);

  const firstDay = await getFacts(db, { now: '2026-12-24T23:30:00Z' }); // 25 Dec 00:30 Madrid
  assert.equal(firstDay.body.month, '2026-12');
  assert.deepEqual(firstDay.body.facts.count.daysWritten, [2]);
  assert.equal(firstDay.body.facts.count.previousMonthCount, 1);
});

test('in early January the open month is December of the previous year', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-15T09:00:00Z');
  seed(db, '2026-12-31T22:30:00Z'); // 31 Dec 23:30 Madrid

  const res = await getFacts(db, { now: '2027-01-10T12:00:00Z' });

  assert.equal(res.body.month, '2026-12');
  assert.deepEqual(res.body.facts.count.daysWritten, [31]);
  assert.equal(res.body.facts.count.previousMonthCount, 1);
});

test('the longest gap counts silent days after the last entry, up to the end of the month', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-01T09:00:00Z');
  seed(db, '2026-11-03T09:00:00Z');

  const res = await getFacts(db, { now: '2026-12-05T12:00:00Z' });

  assert.equal(res.body.facts.count.longestGap, 27);
});

test('the longest gap counts silent days before the first entry and stops at today', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-12T09:00:00Z');
  seed(db, '2026-11-20T09:00:00Z');

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  assert.equal(res.body.facts.count.longestGap, 11);
});

test('writing every day so far leaves no gap', async () => {
  const db = memoryCompassDb();
  for (let day = 1; day <= 26; day += 1) {
    seed(db, `2026-11-${String(day).padStart(2, '0')}T09:00:00Z`);
  }

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  assert.equal(res.body.facts.count.longestGap, 0);
});

// Madrid is UTC+2 in summer.
test('uses summer time when placing entries in the month', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-06-30T22:30:00Z'); // 1 Jul 00:30 Madrid
  seed(db, '2026-07-31T21:30:00Z'); // 31 Jul 23:30 Madrid
  seed(db, '2026-07-31T22:30:00Z'); // 1 Aug 00:30 Madrid

  const res = await getFacts(db, { now: '2026-08-10T12:00:00Z' });

  assert.equal(res.body.month, '2026-07');
  assert.deepEqual(res.body.facts.count.daysWritten, [1, 31]);
});

test('facts never include entry text', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-05T09:00:00Z', { content: 'A very private sentence.' });
  seed(db, '2026-11-06T09:00:00Z', { content: 'Another secret thought.' });

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  const body = JSON.stringify(res.body);
  assert.ok(!body.includes('private sentence'));
  assert.ok(!body.includes('secret thought'));
});

test("one user's facts never count another user's entries", async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-05T09:00:00Z', { userId: USER_B });
  seed(db, '2026-10-05T09:00:00Z', { userId: USER_B });
  seed(db, '2026-11-09T09:00:00Z');

  const res = await getFacts(db, { userId: USER_A, now: '2026-11-26T12:00:00Z' });

  assert.deepEqual(res.body.facts.count, {
    entryCount: 1,
    daysWritten: [9],
    previousMonthCount: 0,
    longestGap: 17,
  });
});
