import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrentMonthlyReflection,
  postCurrentMonthlyReflection,
} from './monthlyReflections.controller.js';
import {
  acceptCompassSuggestion,
  dismissCompassSuggestion,
} from '../compass/compass.controller.js';
import { postCurrentJournalSummary } from '../journalSummaries/journalSummaries.controller.js';
import { memoryCompassDb } from '../compass/compass.testDb.js';

// Run as a server in Madrid would: a DATE must not shift by the local offset.
process.env.TZ = 'Europe/Madrid';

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
    send() {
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
    return raw;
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

const send = async (handler, { db, now, userId = USER_A, model, params, body }) => {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const res = mockRes();
  try {
    await handler(
      {
        user: { id: userId },
        db,
        params,
        body,
        reflectionCompletion: model?.complete,
        summaryCompletion: model?.complete,
        headers: { 'accept-language': 'en' },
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

// Madrid is UTC+1 in November.
const NOV_26 = '2026-11-26T12:00:00Z';

const seedNovember = (db, userId = USER_A) =>
  [
    ['2026-11-02T09:00:00Z', 'Work was heavy.'],
    ['2026-11-09T23:30:00Z', 'Work again, but I said no.'], // 10 Nov in Madrid
    ['2026-11-14T09:00:00Z', 'I cannot see a way out.'],
    ['2026-11-20T09:00:00Z', 'A quiet Sunday.'],
    ['2026-11-22T09:00:00Z', 'Ran by the river.'],
  ].map(([at, content]) => db.seedEntry({ userId, content, createdAt: new Date(at) }));

const highlight = (entry, overrides = {}) => ({
  entry,
  quote: `Quote from ${entry}.`,
  reason: 'standout',
  why: `Why ${entry} matters.`,
  ...overrides,
});

test('highlights keep at most 3 with real entry labels, and carry the entry link and its Madrid date', async () => {
  const db = memoryCompassDb();
  const entries = seedNovember(db);

  const res = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      highlights: [
        highlight('E9'),
        highlight('E2', { reason: 'pattern', quote: 'I said no.' }),
        highlight('E1', { reason: 'unknown' }),
        highlight('E4', { why: '' }),
        highlight('E2', { quote: 'Same entry twice.' }),
        highlight('E5'),
        highlight('E1'),
        highlight('E4'),
      ],
    })),
  });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.reflection.highlights, [
    { entryId: entries[1].id, date: '2026-11-10', quote: 'I said no.', reason: 'pattern', why: 'Why E2 matters.' },
    { entryId: entries[4].id, date: '2026-11-22', quote: 'Quote from E5.', reason: 'standout', why: 'Why E5 matters.' },
    { entryId: entries[0].id, date: '2026-11-02', quote: 'Quote from E1.', reason: 'standout', why: 'Why E1 matters.' },
  ]);

  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.reflection.highlights, res.body.reflection.highlights);
});

test('an entry the model marks as a crisis entry is never highlighted', async () => {
  const db = memoryCompassDb();
  const entries = seedNovember(db);

  const res = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      crisisEntries: ['E3'],
      highlights: [highlight('E3'), highlight('E4')],
    })),
  });

  assert.deepEqual(
    res.body.reflection.highlights.map((h) => h.entryId),
    [entries[3].id],
  );
});

test('a deleted entry keeps its highlight quote and date, and loses its link', async () => {
  const db = memoryCompassDb();
  const entries = seedNovember(db);
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ highlights: [highlight('E2'), highlight('E4')] })),
  });

  db.deleteEntry(entries[1].id);
  const read = await getCurrent(db, { now: NOV_26 });

  assert.deepEqual(read.body.reflection.highlights, [
    { entryId: null, date: '2026-11-10', quote: 'Quote from E2.', reason: 'standout', why: 'Why E2 matters.' },
    { entryId: entries[3].id, date: '2026-11-20', quote: 'Quote from E4.', reason: 'standout', why: 'Why E4 matters.' },
  ]);
});

test('regenerating replaces the highlights', async () => {
  const db = memoryCompassDb();
  const entries = seedNovember(db);
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ highlights: [highlight('E1'), highlight('E2')] })),
  });

  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ highlights: [highlight('E5')] })),
  });

  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.reflection.highlights.map((h) => h.entryId), [entries[4].id]);
});

test("Goal progress keeps only the user's real Goals, once each, with a valid status", async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Run a half marathon.' });
  db.seedItem({ userId: USER_A, kind: 'memory', content: 'Works as a nurse.' });
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Say no more often.' });

  const res = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      goals: [
        { goal: 'G2', status: 'advanced', line: 'You said no twice.', evidence: 'I said no.' },
        { goal: 'G3', status: 'advanced', line: 'There is no third goal.' },
        { goal: 'M1', status: 'advanced', line: 'A memory is not a goal.' },
        { goal: 'G1', status: 'finished', line: 'Not a status.' },
        { goal: 'G1', status: 'no_news', line: 'No running this month.', evidence: '' },
        { goal: 'G2', status: 'no_news', line: 'Second take on G2.' },
      ],
    })),
  });

  const expected = [
    { goal: 'Say no more often.', status: 'advanced', line: 'You said no twice.', evidence: 'I said no.' },
    { goal: 'Run a half marathon.', status: 'no_news', line: 'No running this month.', evidence: null },
  ];
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.reflection.goals, expected);
  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.reflection.goals, expected);
});

test("the model sees the user's own Goals and Memories, not another user's", async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Run a half marathon.' });
  db.seedItem({ userId: USER_A, kind: 'memory', content: 'Works as a nurse.' });
  db.seedItem({ userId: USER_B, kind: 'goal', content: "B's secret goal." });
  const model = fakeModel(reflectionJson());

  await generate(db, { now: NOV_26, model });

  const user = model.calls[0].find((m) => m.role === 'user').content;
  assert.ok(user.includes('Run a half marathon.'));
  assert.ok(user.includes('Works as a nurse.'));
  assert.ok(!user.includes("B's secret goal."));
});

test('valid Compass suggestions are stored and returned; invalid ones are dropped without failing', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Run a half marathon.' });

  const res = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      compass: [
        { action: 'add', kind: 'memory', content: 'Says no at work now.' },
        { action: 'add', kind: 'mood', content: 'Sad.' },
        { action: 'remove', target: 'G7' },
        { action: 'update', target: 'G1', content: 'Run a full marathon.' },
        'not an object',
      ],
    })),
  });

  assert.equal(res.statusCode, 201);
  const summary = (list) => list.map((s) => [s.action, s.kind, s.content]);
  assert.deepEqual(summary(res.body.compassSuggestions), [
    ['add', 'memory', 'Says no at work now.'],
    ['update', 'goal', 'Run a full marathon.'],
  ]);
  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(summary(read.body.compassSuggestions), summary(res.body.compassSuggestions));
});

test('Compass suggestions that are not even a list leave the reflection intact', async () => {
  const db = memoryCompassDb();
  seedNovember(db);

  const res = await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ compass: { action: 'add' } })),
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.reflection.opening, 'You wrote often this month.');
  assert.deepEqual(res.body.compassSuggestions, []);
});

test('a monthly suggestion is accepted and dismissed through Compass, and a dismissed one is not suggested again', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  const model = fakeModel(reflectionJson({
    compass: [
      { action: 'add', kind: 'memory', content: 'Says no at work now.' },
      { action: 'add', kind: 'goal', content: 'Rest on Sundays.' },
    ],
  }));
  const created = await generate(db, { now: NOV_26, model });
  const [memory, goal] = created.body.compassSuggestions;

  const accepted = await send(acceptCompassSuggestion, { db, now: NOV_26, params: { id: memory.id } });
  const dismissed = await send(dismissCompassSuggestion, { db, now: NOV_26, params: { id: goal.id } });

  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.body.item.content, 'Says no at work now.');
  assert.equal(dismissed.statusCode, 204);
  const read = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(read.body.compassSuggestions, []);

  // Within the 28-day cooldown the same goal is dropped, and the model is told about it.
  const again = await generate(db, { now: '2026-11-28T12:00:00Z', model });
  assert.deepEqual(again.body.compassSuggestions, []);
  assert.match(model.calls[1].find((m) => m.role === 'user').content, /Rest on Sundays/);
});

test("a weekly summary does not wipe the Monthly Reflection's pending suggestions, nor the other way round", async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  db.seedEntry({ userId: USER_A, content: 'Late November entry.', createdAt: new Date('2026-11-25T09:00:00Z') });
  const monthly = (content) => generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({ compass: [{ action: 'add', kind: 'memory', content }] })),
  });

  assert.equal((await monthly('First monthly memory.')).statusCode, 201);
  const weekly = await send(postCurrentJournalSummary, {
    db,
    now: NOV_26,
    model: fakeModel(JSON.stringify({
      summary: 'You wrote about work.',
      mainTopics: ['Work'],
      bestQuote: 'Work was heavy',
      socratic: 'What would change?',
      machiavelli: 'What are you optimizing for?',
      compass: [{ action: 'add', kind: 'memory', content: 'Weekly memory.' }],
    })),
  });
  assert.equal(weekly.statusCode, 201);
  const afterWeekly = await getCurrent(db, { now: NOV_26 });
  assert.deepEqual(afterWeekly.body.compassSuggestions.map((s) => s.content), ['First monthly memory.']);

  assert.equal((await monthly('Second monthly memory.')).statusCode, 201);

  const pending = db.suggestions.filter((s) => s.status === 'pending').map((s) => s.content).sort();
  assert.deepEqual(pending, ['Second monthly memory.', 'Weekly memory.']);
});

test("user A never reads user B's highlights, Goals or suggestions, nor acts on B's suggestions", async () => {
  const db = memoryCompassDb();
  seedNovember(db, USER_B);
  db.seedItem({ userId: USER_B, kind: 'goal', content: "B's goal." });
  const created = await generate(db, {
    now: NOV_26,
    userId: USER_B,
    model: fakeModel(reflectionJson({
      highlights: [highlight('E1')],
      goals: [{ goal: 'G1', status: 'advanced', line: "B's progress." }],
      compass: [{ action: 'add', kind: 'memory', content: "B's memory." }],
    })),
  });
  const [bSuggestion] = created.body.compassSuggestions;

  const read = await getCurrent(db, { now: NOV_26, userId: USER_A });
  assert.equal(read.body.reflection, null);
  assert.deepEqual(read.body.compassSuggestions, []);

  const accept = await send(acceptCompassSuggestion, { db, now: NOV_26, userId: USER_A, params: { id: bSuggestion.id } });
  const dismiss = await send(dismissCompassSuggestion, { db, now: NOV_26, userId: USER_A, params: { id: bSuggestion.id } });
  assert.equal(accept.statusCode, 404);
  assert.equal(dismiss.statusCode, 404);

  // A's own month, generated with the same labels, never resolves to B's goal or entries.
  seedNovember(db, USER_A);
  const mine = await generate(db, {
    now: NOV_26,
    userId: USER_A,
    model: fakeModel(reflectionJson({
      highlights: [highlight('E1')],
      goals: [{ goal: 'G1', status: 'advanced', line: 'No goal of mine.' }],
    })),
  });
  assert.deepEqual(mine.body.reflection.goals, []);
  assert.notEqual(mine.body.reflection.highlights[0].entryId, created.body.reflection.highlights[0].entryId);

  const bRead = await getCurrent(db, { now: NOV_26, userId: USER_B });
  assert.equal(bRead.body.reflection.goals[0].line, "B's progress.");
  assert.deepEqual(bRead.body.compassSuggestions.map((s) => s.content), ["B's memory."]);
  assert.equal(bRead.body.reflection.highlights.length, 1);
});

test('a Concern Flag month stores and returns no highlights, Goals or suggestions, and clears earlier ones', async () => {
  const db = memoryCompassDb();
  seedNovember(db);
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Run a half marathon.' });
  await generate(db, {
    now: NOV_26,
    model: fakeModel(reflectionJson({
      highlights: [highlight('E1')],
      goals: [{ goal: 'G1', status: 'advanced', line: 'You ran.' }],
      compass: [{ action: 'add', kind: 'memory', content: 'Earlier suggestion.' }],
    })),
  });

  const flagged = await generate(db, {
    now: NOV_26,
    model: fakeModel(JSON.stringify({
      concern: true,
      highlights: [highlight('E2')],
      goals: [{ goal: 'G1', status: 'advanced', line: 'Ignored.' }],
      compass: [{ action: 'add', kind: 'memory', content: 'Flagged suggestion.' }],
    })),
  });

  assert.equal(flagged.statusCode, 201);
  for (const res of [flagged, await getCurrent(db, { now: NOV_26 })]) {
    assert.equal(res.body.reflection.concern, true);
    assert.equal(res.body.reflection.highlights, undefined);
    assert.equal(res.body.reflection.goals, undefined);
    assert.deepEqual(res.body.compassSuggestions, []);
  }
  assert.deepEqual(db.suggestions.filter((s) => s.status === 'pending'), []);
});
