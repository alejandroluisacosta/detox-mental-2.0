import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrentMonthlyReflection,
  postCurrentMonthlyReflection,
} from './monthlyReflections.controller.js';
import { memoryCompassDb } from '../compass/compass.testDb.js';
import { getMonthlyReflectionForUser } from './monthlyReflections.service.js';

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

/** Fake model: records the messages it was sent and answers with `raw`. */
const fakeModel = (raw) => {
  const calls = [];
  const complete = async ({ messages }) => {
    calls.push(messages);
    if (raw instanceof Error) throw raw;
    return typeof raw === 'function' ? raw(calls.length) : raw;
  };
  return { complete, calls };
};

const reflectionJson = (overrides = {}) =>
  JSON.stringify({
    opening: 'You wrote often this month.',
    body: 'Work came back again and again.\n\nRest felt earned.',
    patterns: [],
    ...overrides,
  });

const send = async (handler, { db, now, userId = USER_A, model, locale = 'en' }) => {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const res = mockRes();
  try {
    await handler(
      {
        user: { id: userId },
        db,
        reflectionCompletion: model?.complete,
        headers: { 'accept-language': locale },
        on: () => {},
        removeListener: () => {},
      },
      res,
    );
  } finally {
    mock.timers.reset();
  }
  return res;
};

const getCurrent = (db, options) => send(getCurrentMonthlyReflection, { db, ...options });
const generate = (db, options) => send(postCurrentMonthlyReflection, { db, ...options });

afterEach(() => mock.timers.reset());

const seed = (db, isoInstant, { userId = USER_A, content = 'An entry.', topics = [], prompt = null } = {}) =>
  db.seedEntry({ userId, content, topics, prompt, createdAt: new Date(isoInstant) });

// Madrid is UTC+1 in November and December.
const NOV_26 = '2026-11-26T12:00:00Z';

const seedNovember = (db, options) => [
  seed(db, '2026-11-02T09:00:00Z', { content: 'Work was heavy.', ...options }),
  seed(db, '2026-11-09T09:00:00Z', { content: 'Work again, but I said no.', ...options }),
  seed(db, '2026-11-20T09:00:00Z', { content: 'A quiet Sunday.', ...options }),
];

test('before generating, the current reflection is empty and can be generated with the full quota', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const res = await getCurrent(db, { now: NOV_26 });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.month, '2026-11');
  assert.deepEqual(res.body.availability, { canGenerate: true, reason: null });
  assert.deepEqual(res.body.quota, { limit: 2, used: 0, remaining: 2 });
  assert.equal(res.body.entryCount, 3);
  assert.equal(res.body.reflection, null);
});

test('generating stores the reflection, and reading it back is free', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  const model = fakeModel(reflectionJson());

  const created = await generate(db, { now: NOV_26, model });

  assert.equal(created.statusCode, 201);
  assert.equal(created.body.reflection.opening, 'You wrote often this month.');
  assert.equal(created.body.reflection.body, 'Work came back again and again.\n\nRest felt earned.');
  assert.deepEqual(created.body.quota, { limit: 2, used: 1, remaining: 1 });

  for (let i = 0; i < 3; i += 1) {
    const read = await getCurrent(db, { now: '2026-12-03T12:00:00Z' });
    assert.equal(read.body.reflection.opening, 'You wrote often this month.');
    assert.deepEqual(read.body.quota, { limit: 2, used: 1, remaining: 1 });
  }
  assert.equal(model.calls.length, 1);
});

test('patterns keep only known entry labels, drop those with fewer than 2 entries, and count entries on the server', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  const model = fakeModel(reflectionJson({
    patterns: [
      { title: 'Saying no at work', detail: 'Work keeps coming back.', entries: ['E1', 'E2', 'E9', 'E2'], count: 7 },
      { title: 'Invented from one entry', detail: 'Only one real entry.', entries: ['E3', 'E42'] },
      { title: 'No entries at all', detail: 'Nothing.', entries: [] },
      { title: 'Rest and work', detail: 'Both ends of the month.', entries: ['E1', 'E3'] },
    ],
  }));

  const created = await generate(db, { now: NOV_26, model });

  assert.equal(created.statusCode, 201);
  const { reflection } = created.body;
  assert.equal(reflection.entryCount, 3);
  assert.deepEqual(reflection.entryDays, [2, 9, 20]);
  assert.deepEqual(reflection.patterns, [
    { title: 'Saying no at work', detail: 'Work keeps coming back.', entryCount: 2, entryPositions: [0, 1] },
    { title: 'Rest and work', detail: 'Both ends of the month.', entryCount: 2, entryPositions: [0, 2] },
  ]);
});

test('the reflection lists the month topics by how often they were tagged', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { topics: ['work', 'private'] });
  seed(db, '2026-11-09T09:00:00Z', { topics: ['work'] });
  seed(db, '2026-11-20T09:00:00Z', { topics: ['reflection', 'work'] });

  const created = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson()) });

  assert.deepEqual(created.body.reflection.topics, [
    { topic: 'work', count: 3 },
    { topic: 'private', count: 1 },
    { topic: 'reflection', count: 1 },
  ]);
});

test('a deleted entry leaves the stored pattern and its counts intact', async () => {
  const db = memoryCompassDb();
  const [first] = seedNovember(db);
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      patterns: [{ title: 'Work', detail: 'Work.', entries: ['E1', 'E2'] }],
    })),
  });

  db.deleteEntry(first.id);
  const read = await getCurrent(db, { now: NOV_26 });

  assert.equal(read.body.reflection.entryCount, 3);
  assert.deepEqual(read.body.reflection.patterns[0].entryPositions, [0, 1]);
});

test('the model gets every entry of the month labelled E1, E2… in date order', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-10-31T22:30:00Z', { content: 'October entry, not this month.' });
  seed(db, '2026-11-20T09:00:00Z', { content: 'Third by date.' });
  seed(db, '2026-11-02T09:00:00Z', { content: 'First by date.' });
  seed(db, '2026-11-09T09:00:00Z', { content: 'Second by date.' });
  seed(db, '2026-11-10T09:00:00Z', { content: 'Someone else.', userId: USER_B });
  const model = fakeModel(reflectionJson());

  await generate(db, { now: NOV_26, model, locale: 'es' });

  const sent = model.calls[0].find((m) => m.role === 'user').content;
  assert.ok(!sent.includes('October entry'));
  assert.ok(!sent.includes('Someone else'));
  const first = sent.indexOf('E1');
  const second = sent.indexOf('E2');
  const third = sent.indexOf('E3');
  assert.ok(first > -1 && first < sent.indexOf('First by date.'));
  assert.ok(sent.indexOf('First by date.') < second && second < sent.indexOf('Second by date.'));
  assert.ok(sent.indexOf('Second by date.') < third && third < sent.indexOf('Third by date.'));
  assert.ok(!sent.includes('E4'));
});

test('the locale picks the instructions the model gets: Spanish and English users get different ones', async () => {
  const systemPromptFor = async (locale) => {
    const db = memoryCompassDb();
    seedNovember(db);
    const model = fakeModel(reflectionJson());
    await generate(db, { now: NOV_26, model, locale });
    return model.calls[0].find((m) => m.role === 'system').content;
  };

  assert.notEqual(await systemPromptFor('es'), await systemPromptFor('en'));
});

test('an entry that answered a question reaches the model with that question, inside its own entry', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { content: 'Free writing.' });
  seed(db, '2026-11-09T09:00:00Z', {
    content: 'I would paint.',
    prompt: 'What would you do if nobody watched?',
  });
  seed(db, '2026-11-20T09:00:00Z', { content: 'A quiet Sunday.' });
  const model = fakeModel(reflectionJson());

  await generate(db, { now: NOV_26, model });

  const sent = model.calls[0].find((m) => m.role === 'user').content;
  const question = sent.indexOf('What would you do if nobody watched?');
  assert.ok(question > sent.indexOf('### E2'), 'the question sits in E2');
  assert.ok(question < sent.indexOf('### E3'), 'the question sits in E2, not E3');
  assert.equal(sent.split('What would you do if nobody watched?').length - 1, 1);
});

test('a long month is trimmed evenly: every entry keeps a share and the input stays near 40,000 characters', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z', { content: `SHORT-START ${'s'.repeat(300)} SHORT-END` });
  for (let day = 3; day <= 12; day += 1) {
    seed(db, `2026-11-${String(day).padStart(2, '0')}T09:00:00Z`, {
      content: `LONG-${day}-START ${'x'.repeat(20_000)} LONG-${day}-END`,
    });
  }
  const model = fakeModel(reflectionJson());

  await generate(db, { now: NOV_26, model });

  const user = model.calls[0].find((m) => m.role === 'user').content;
  assert.ok(user.length <= 42_000, `user message is ${user.length} chars`);
  assert.ok(user.includes('SHORT-END'), 'a short entry is not cut');
  for (let day = 3; day <= 12; day += 1) {
    assert.ok(user.includes(`LONG-${day}-START`), `entry ${day} is represented`);
    assert.ok(!user.includes(`LONG-${day}-END`), `entry ${day} is trimmed`);
  }
  assert.ok(user.includes('E11'));
});

test('a third generation in the same month is rejected with 429 and leaves the reflection as it was', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ opening: 'First.' })) });
  const second = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ opening: 'Second.' })) });
  const third = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ opening: 'Third.' })) });

  assert.equal(second.statusCode, 201);
  assert.equal(third.statusCode, 429);
  const read = await getCurrent(db, { now: NOV_26 });
  assert.equal(read.body.reflection.opening, 'Second.');
  assert.deepEqual(read.body.quota, { limit: 2, used: 2, remaining: 0 });
  assert.deepEqual(read.body.availability, { canGenerate: false, reason: 'quota_exhausted' });
});

test('the quota is checked before the model is called', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson()) });
  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson()) });
  const model = fakeModel(reflectionJson());

  await generate(db, { now: NOV_26, model });

  assert.equal(model.calls.length, 0);
});

test('regenerating replaces the stored reflection and its patterns', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      opening: 'Old opening.',
      patterns: [{ title: 'Old pattern', detail: 'Old.', entries: ['E1', 'E2'] }],
    })),
  });
  seed(db, '2026-11-27T09:00:00Z', { content: 'A new entry after the first generation.' });

  const again = await generate(db, {
    now: '2026-11-28T12:00:00Z',
    model: fakeModel(reflectionJson({ opening: 'New opening.' })),
  });

  assert.equal(again.statusCode, 201);
  const read = await getCurrent(db, { now: '2026-11-28T12:00:00Z' });
  assert.equal(read.body.reflection.opening, 'New opening.');
  assert.deepEqual(read.body.reflection.patterns, []);
  assert.equal(read.body.reflection.entryCount, 4);
});

test('fewer than 2 entries in the month cannot be generated, with a reason the UI can show', async () => {
  const db = memoryCompassDb();
  seed(db, '2026-11-02T09:00:00Z');
  seed(db, '2026-10-20T09:00:00Z');
  const model = fakeModel(reflectionJson());

  const res = await generate(db, { now: NOV_26, model });

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.code, 'monthly_reflection_need_entries');
  assert.equal(res.body.entryCount, 1);
  assert.equal(res.body.minEntries, 2);
  assert.ok(res.body.message.length > 0);
  assert.equal(model.calls.length, 0);

  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.availability, { canGenerate: false, reason: 'not_enough_entries' });
  assert.equal(read.body.reflection, null);
});

test('on the 24th the generation is for the previous month, and on the 25th for the new one with a fresh quota', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  seed(db, '2026-12-02T09:00:00Z', { content: 'December one.' });
  seed(db, '2026-12-03T09:00:00Z', { content: 'December two.' });

  const nov = await generate(db, {
    now: '2026-12-24T22:30:00Z', // 24 Dec 23:30 Madrid
    model: fakeModel(reflectionJson({ opening: 'November.' })),
  });
  assert.equal(nov.body.month, '2026-11');
  await generate(db, { now: '2026-12-24T22:40:00Z', model: fakeModel(reflectionJson({ opening: 'November again.' })) });

  const decModel = fakeModel(reflectionJson({ opening: 'December.' }));
  const dec = await generate(db, { now: '2026-12-24T23:30:00Z', model: decModel }); // 25 Dec 00:30 Madrid

  assert.equal(dec.statusCode, 201);
  assert.equal(dec.body.month, '2026-12');
  assert.deepEqual(dec.body.quota, { limit: 2, used: 1, remaining: 1 });
  const sent = decModel.calls[0].map((m) => m.content).join('\n');
  assert.ok(sent.includes('December one.'));
  assert.ok(!sent.includes('Work was heavy.'));
});

test("in early January the open month is December, and November's reflection is no longer current", async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson()) });
  seed(db, '2026-12-30T09:00:00Z');
  seed(db, '2026-12-31T22:30:00Z'); // 31 Dec 23:30 Madrid

  const read = await getCurrent(db, { now: '2027-01-10T12:00:00Z' });

  assert.equal(read.body.month, '2026-12');
  assert.equal(read.body.reflection, null);
  assert.equal(read.body.entryCount, 2);
  assert.deepEqual(read.body.quota, { limit: 2, used: 0, remaining: 2 });
});

test('unreadable model output returns 502 and does not use up the quota', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const res = await generate(db, { now: NOV_26, model: fakeModel('not json at all') });
  const noBody = await generate(db, { now: NOV_26, model: fakeModel(JSON.stringify({ opening: 'Only this.' })) });

  assert.equal(res.statusCode, 502);
  assert.equal(noBody.statusCode, 502);
  const read = await getCurrent(db, { now: NOV_26 });
  assert.equal(read.body.reflection, null);
  assert.deepEqual(read.body.quota, { limit: 2, used: 0, remaining: 2 });
});

test('a model timeout returns 504 with a code the UI can show', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  const timeout = Object.assign(new Error('summary_timeout'), { code: 'summary_timeout' });

  const res = await generate(db, { now: NOV_26, model: fakeModel(timeout) });

  assert.equal(res.statusCode, 504);
  assert.equal(res.body.code, 'monthly_reflection_timeout');
});

test("user A never reads or generates from user B's month", async () => {
  const db = memoryCompassDb();
  seedNovember(db, { userId: USER_B });
  await generate(db, {
    now: NOV_26,
    userId: USER_B,
    model: fakeModel(reflectionJson({ opening: "B's reflection." })),
  });

  const read = await getCurrent(db, { now: NOV_26, userId: USER_A });
  assert.equal(read.body.reflection, null);
  assert.equal(read.body.entryCount, 0);
  assert.deepEqual(read.body.quota, { limit: 2, used: 0, remaining: 2 });

  const model = fakeModel(reflectionJson());
  const attempt = await generate(db, { now: NOV_26, userId: USER_A, model });
  assert.equal(attempt.statusCode, 422);
  assert.equal(model.calls.length, 0);

  const bRead = await getCurrent(db, { now: NOV_26, userId: USER_B });
  assert.equal(bRead.body.reflection.opening, "B's reflection.");
});

test('the Socratic Question from call 1 is stored and read back with the reflection', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const created = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ socraticQuestion: '  What are you protecting when you say yes?  ' })),
  });

  assert.equal(created.statusCode, 201);
  assert.equal(created.body.reflection.socraticQuestion, 'What are you protecting when you say yes?');
  const read = await getCurrent(db, { now: NOV_26 });
  assert.equal(read.body.reflection.socraticQuestion, 'What are you protecting when you say yes?');
});

test('a missing, blank, non-string or over-long Socratic Question is stored as none, and the reflection still saves', async () => {
  for (const socraticQuestion of [undefined, '   ', 42, ['Why?'], `${'q'.repeat(500)}?`]) {
    const db = memoryCompassDb();
    seedNovember(db);

    const created = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ socraticQuestion })) });

    assert.equal(created.statusCode, 201, `for ${JSON.stringify(socraticQuestion)?.slice(0, 20)}`);
    const read = await getCurrent(db, { now: NOV_26 });
    assert.equal(read.body.reflection.socraticQuestion, null);
  }
});

test('regenerating replaces the Socratic Question', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ socraticQuestion: 'Old?' })) });

  await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ socraticQuestion: 'New?' })) });

  const read = await getCurrent(db, { now: NOV_26 });
  assert.equal(read.body.reflection.socraticQuestion, 'New?');
});

// ---- Concern Flag (#164) ----

const storedNovember = (db, userId = USER_A) => getMonthlyReflectionForUser(userId, '2026-11', db);

test('a flagged month stores and returns only the Concern Flag: no text, patterns or entry facts', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  const model = fakeModel(reflectionJson({
    concern: true,
    patterns: [{ title: 'Work', detail: 'Work.', entries: ['E1', 'E2'] }],
  }));

  const created = await generate(db, { now: NOV_26, model });

  assert.equal(created.statusCode, 201);
  assert.deepEqual(Object.keys(created.body.reflection).sort(), ['concern', 'generatedAt', 'locale', 'month']);
  assert.equal(created.body.reflection.concern, true);
  assert.deepEqual(created.body.quota, { limit: 2, used: 1, remaining: 1 });

  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.reflection, created.body.reflection);

  const stored = await storedNovember(db);
  assert.equal(stored.concern, true);
  assert.equal(stored.opening, '');
  assert.equal(stored.body, '');
  assert.deepEqual(stored.patterns, []);
});

test('a flagged answer without any reflection text is still stored, not treated as unreadable', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const created = await generate(db, { now: NOV_26, model: fakeModel(JSON.stringify({ concern: true })) });

  assert.equal(created.statusCode, 201);
  assert.equal(created.body.reflection.concern, true);
});

test('only a boolean true raises the flag; an unflagged reflection says concern is false', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const created = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ concern: 'true' })) });

  assert.equal(created.statusCode, 201);
  assert.equal(created.body.reflection.concern, false);
  assert.equal(created.body.reflection.opening, 'You wrote often this month.');
});

test('regenerating swaps between a flagged and a full reflection without leaking the old content', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ patterns: [{ title: 'Work', detail: 'Work.', entries: ['E1', 'E2'] }] })),
  });

  const flagged = await generate(db, { now: NOV_26, model: fakeModel(reflectionJson({ concern: true })) });

  assert.equal(flagged.body.reflection.concern, true);
  assert.equal(flagged.body.reflection.patterns, undefined);
  assert.deepEqual((await storedNovember(db)).patterns, []);

  const db2 = memoryCompassDb();
  seedNovember(db2);
  await generate(db2, { now: NOV_26, model: fakeModel(JSON.stringify({ concern: true })) });
  const full = await generate(db2, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ patterns: [{ title: 'Work', detail: 'Work.', entries: ['E1', 'E2'] }] })),
  });

  assert.equal(full.body.reflection.concern, false);
  assert.equal(full.body.reflection.patterns.length, 1);
});

test('a flagged month stores and returns no Socratic Question', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const created = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ concern: true, socraticQuestion: 'What hurts most?' })),
  });

  assert.equal(created.statusCode, 201);
  assert.equal('socraticQuestion' in created.body.reflection, false);
  assert.equal((await storedNovember(db)).socraticQuestion, null);
});
