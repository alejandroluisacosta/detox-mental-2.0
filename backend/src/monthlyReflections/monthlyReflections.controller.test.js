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

const getFacts = async (db, { userId = USER_A, now, locale = 'en' }) => {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const res = mockRes();
  await getCurrentMonthlyReflectionFacts(
    { user: { id: userId }, db, headers: { 'accept-language': locale } },
    res,
  );
  mock.timers.reset();
  return res;
};

afterEach(() => mock.timers.reset());

const seed = (db, isoInstant, { userId = USER_A, content = 'An entry.', topics = [] } = {}) =>
  db.seedEntry({ userId, content, topics, createdAt: new Date(isoInstant) });

const words = (n, word = 'word') => Array.from({ length: n }, (_, i) => `${word}${i}`).join(' ');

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

test('facts never include entry text, only the most repeated word', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-05T09:00:00Z', { content: 'A very private sentence about Lucia.' });
  seed(db, '2026-11-06T09:00:00Z', { content: 'Another secret thought about Lucia.' });

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  assert.equal(res.body.facts.repeatedWord, 'lucia');
  const body = JSON.stringify(res.body);
  for (const fragment of ['private', 'sentence', 'secret', 'thought', 'Another']) {
    assert.ok(!body.includes(fragment), `response leaks "${fragment}"`);
  }
});

test('words: total, book pages, minutes to read and the longest entry by its Madrid date', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { content: words(300) });
  seed(db, '2026-11-04T23:30:00Z', { content: `  ${words(520)}\n\n` }); // 5 Nov 00:30 Madrid
  seed(db, '2026-11-09T09:00:00Z', { content: words(380) });

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  // 1,200 words: 3 book pages at 400 words a page, about 5 minutes at 230 words a minute.
  assert.deepEqual(res.body.facts.words, {
    total: 1200,
    bookPages: 3,
    readMinutes: 5,
    longestEntry: { date: '2026-11-05', words: 520 },
  });
});

test('rhythm: parts of the day split at 6, 12 and 20 o\'clock Madrid time', async () => {
  const db = memoryCompassDb();
  // Madrid is UTC+1 in November.
  seed(db, '2026-11-02T04:59:00Z'); // 05:59 late night
  seed(db, '2026-11-02T05:00:00Z'); // 06:00 morning
  seed(db, '2026-11-02T10:59:00Z'); // 11:59 morning
  seed(db, '2026-11-02T11:00:00Z'); // 12:00 afternoon
  seed(db, '2026-11-02T18:59:00Z'); // 19:59 afternoon
  seed(db, '2026-11-02T19:00:00Z'); // 20:00 night
  seed(db, '2026-11-03T22:40:00Z'); // 23:40 night
  seed(db, '2026-11-04T22:50:00Z'); // 23:50 night
  seed(db, '2026-11-05T23:00:00Z'); // 6 Nov 00:00 late night

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  const { rhythm } = res.body.facts;
  assert.deepEqual(rhythm.partsOfDay, { morning: 2, afternoon: 2, night: 3, lateNight: 2 });
  assert.equal(rhythm.dominantPart, 'night');
  assert.equal(rhythm.usualTime, '23:40');
});

test('rhythm: the top weekday and the weekend count use Madrid dates', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-01T23:30:00Z'); // Sun 1 Nov UTC, Mon 2 Nov 00:30 Madrid
  seed(db, '2026-11-09T09:00:00Z'); // Mon
  seed(db, '2026-11-11T09:00:00Z'); // Wed
  seed(db, '2026-11-14T09:00:00Z'); // Sat
  seed(db, '2026-11-14T22:59:00Z'); // Sat 23:59 Madrid
  seed(db, '2026-11-14T23:30:00Z'); // Sun 15 Nov 00:30 Madrid

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  const { rhythm } = res.body.facts;
  assert.deepEqual(rhythm.topWeekday, { weekday: 1, count: 2 }); // ISO: Monday is 1
  assert.equal(rhythm.weekendCount, 3);
});

test('topics: entries per built-in and custom topic, most used first, and the topic of the month', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { topics: ['work', 'Running'] });
  seed(db, '2026-11-03T09:00:00Z', { topics: ['Running'] });
  seed(db, '2026-11-04T09:00:00Z', { topics: ['Running', 'reflection'] });
  seed(db, '2026-11-05T09:00:00Z', { topics: ['work'] });
  seed(db, '2026-11-06T09:00:00Z');
  seed(db, '2026-11-07T09:00:00Z', { userId: USER_B, topics: ['worries', 'worries2', 'worries3'] });

  const res = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  assert.deepEqual(res.body.facts.topics, {
    topicOfMonth: 'Running',
    perTopic: [
      { topic: 'Running', count: 3 },
      { topic: 'work', count: 2 },
      { topic: 'reflection', count: 1 },
    ],
  });
});

test('the most repeated word ignores the stopwords of the request locale', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { content: 'Que la lluvia que cae, que la noche que vuelve.' });
  seed(db, '2026-11-03T09:00:00Z', { content: 'La lluvia otra vez, y la lluvia que no para.' });
  seed(db, '2026-11-04T09:00:00Z', { content: 'The rain and the night.' });

  const es = await getFacts(db, { now: '2026-11-26T12:00:00Z', locale: 'es' });
  const en = await getFacts(db, { now: '2026-11-26T12:00:00Z', locale: 'en' });

  // Spanish: "que" (5) and "la" (4) are stopwords, so "lluvia" (3) wins.
  assert.equal(es.body.facts.repeatedWord, 'lluvia');
  // English: "the" is a stopword, but Spanish "que" is not.
  assert.equal(en.body.facts.repeatedWord, 'que');
});

test('thin data: groups without enough data are left out', async () => {
  const empty = await getFacts(memoryCompassDb(), { now: '2026-11-26T12:00:00Z' });
  assert.deepEqual(Object.keys(empty.body.facts), ['count']);

  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { content: 'One short untagged entry.' });

  const one = await getFacts(db, { now: '2026-11-26T12:00:00Z' });

  // One entry has words, but no rhythm, no topics and no repeated word.
  assert.deepEqual(Object.keys(one.body.facts).sort(), ['count', 'words']);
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
