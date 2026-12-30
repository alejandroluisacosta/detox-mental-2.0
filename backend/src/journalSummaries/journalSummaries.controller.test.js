import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { runHandler } from '../errors/runHandler.testHelper.js';
import {
  getCurrentJournalSummary,
  postCurrentJournalSummary,
  postCurrentJournalSummaryRevision,
} from './journalSummaries.controller.js';
import { getWeekBounds } from './summaryWeek.js';
import { failingLlm, fakeLlm } from '../llm/llm.testHelper.js';
import { memoryCompassDb } from '../compass/compass.testDb.js';

const USER_A = 'a0000000-0000-4000-8000-00000000000a';
const DAY_MS = 24 * 60 * 60 * 1000;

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

const summaryJson = (compass) =>
  JSON.stringify({
    summary: 'You wrote about work.',
    mainTopics: ['Work'],
    bestQuote: 'I keep building',
    socratic: 'What would change?',
    machiavelli: 'What are you optimizing for?',
    ...(compass === undefined ? {} : { compass }),
  });

beforeEach(() => mock.method(console, 'log', () => {}));
afterEach(() => mock.restoreAll());

/** Answers with `raw`, or with `raw(n)` on the nth call. */
const fakeModel = (raw) =>
  fakeLlm((_call, n) => (typeof raw === 'function' ? raw(n) : raw));

const seedWeek = (db) => {
  const now = Date.now();
  db.seedEntry({ userId: USER_A, content: 'I keep building my app at night.', createdAt: new Date(now - 60_000) });
  db.seedEntry({ userId: USER_A, content: 'Work felt heavy again.', createdAt: new Date(now - 120_000) });
};

const send = async (handler, { db, model, body, locale = 'en', onListening }) => {
  const res = mockRes();
  const listeners = {};
  await runHandler(
    handler,
    {
      user: { id: USER_A },
      body,
      db,
      llm: model,
      headers: { 'accept-language': locale },
      on: (event, fn) => {
        listeners[event] = fn;
        onListening?.(listeners);
      },
      removeListener: () => {},
    },
    res,
  );
  return res;
};

test('generation still returns the summary (201) when the compass output is invalid', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const model = fakeModel(
    summaryJson([
      { action: 'add', kind: 'mood', content: 'Sad.' },
      { action: 'remove', target: 'M42' },
      'not an object',
    ]),
  );

  const res = await send(postCurrentJournalSummary, { db, model });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.summary.summaryText, 'You wrote about work.');
  assert.deepEqual(res.body.compassSuggestions, []);
  assert.equal(db.suggestions.length, 0);
});

test('generation stores valid suggestions and returns them; GET current returns them too', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const model = fakeModel(
    summaryJson([{ action: 'add', kind: 'memory', content: 'Building a journaling app.' }]),
  );

  const res = await send(postCurrentJournalSummary, { db, model });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(
    res.body.compassSuggestions.map((s) => [s.action, s.kind, s.content]),
    [['add', 'memory', 'Building a journaling app.']],
  );

  const current = await send(getCurrentJournalSummary, { db });
  assert.equal(current.statusCode, 200);
  assert.deepEqual(
    current.body.compassSuggestions.map((s) => s.id),
    res.body.compassSuggestions.map((s) => s.id),
  );
  assert.equal(current.body.compassItemCount, 0);
});

test('GET current reports the Compass item count for the nudge', async () => {
  const db = memoryCompassDb();
  db.seedItem({ userId: USER_A, kind: 'goal', content: 'Launch.' });
  db.seedItem({ userId: 'someone-else', kind: 'goal', content: 'Not mine.' });

  const res = await send(getCurrentJournalSummary, { db });
  assert.equal(res.body.compassItemCount, 1);
  assert.deepEqual(res.body.compassSuggestions, []);
});

test('the prompt sent to the model contains the user\'s Compass items', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  db.seedItem({ userId: USER_A, kind: 'memory', content: 'Building Detox Mental as a side project.' });
  const model = fakeModel(summaryJson([]));

  await send(postCurrentJournalSummary, { db, model });

  const promptText = model.calls[0].messages.map((m) => m.content).join('\n');
  assert.match(promptText, /Building Detox Mental as a side project\./);
});

test('regenerating replaces pending suggestions but keeps dismissed ones', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const model = fakeModel((n) =>
    n === 1
      ? summaryJson([
          { action: 'add', kind: 'memory', content: 'First fact.' },
          { action: 'add', kind: 'goal', content: 'First goal.' },
        ])
      : summaryJson([{ action: 'add', kind: 'memory', content: 'Second fact.' }]),
  );

  const first = await send(postCurrentJournalSummary, { db, model });
  const summaryId = first.body.summary.id;
  const dismissed = db.suggestions.find((s) => s.content === 'First goal.');
  dismissed.status = 'dismissed';
  dismissed.dismissed_at = new Date();

  const second = await send(postCurrentJournalSummary, { db, model });
  assert.equal(second.statusCode, 201);
  assert.equal(second.body.summary.id, summaryId);

  const byStatus = (status) =>
    db.suggestions.filter((s) => s.status === status).map((s) => s.content);
  assert.deepEqual(byStatus('pending'), ['Second fact.']);
  assert.deepEqual(byStatus('dismissed'), ['First goal.']);

  // The dismissed text is passed to the model as "do not suggest again".
  const secondPrompt = model.calls[1].messages.map((m) => m.content).join('\n');
  assert.match(secondPrompt, /First goal\./);
});

test('revising replaces the pending suggestions with the revision\'s set', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const model = fakeModel((n) =>
    n === 1
      ? summaryJson([{ action: 'add', kind: 'memory', content: 'From the first draft.' }])
      : summaryJson([{ action: 'add', kind: 'memory', content: 'From your comment.' }]),
  );

  await send(postCurrentJournalSummary, { db, model });
  const revised = await send(postCurrentJournalSummaryRevision, {
    db,
    model,
    body: {
      comments: [
        { section: 'summaryText', quotedText: 'You wrote about work.', note: 'I am already building an app.' },
      ],
    },
  });

  assert.equal(revised.statusCode, 201);
  assert.deepEqual(revised.body.compassSuggestions.map((s) => s.content), ['From your comment.']);
  assert.deepEqual(
    db.suggestions.filter((s) => s.status === 'pending').map((s) => s.content),
    ['From your comment.'],
  );
  const revisionPrompt = model.calls[1].messages.map((m) => m.content).join('\n');
  assert.match(revisionPrompt, /I am already building an app\./);
});

test('only suggestions dismissed within the last 28 days reach the prompt', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const old = db.seedSummary({ userId: USER_A, weekStart: '2020-01-06' });
  const now = Date.now();
  db.seedSuggestion({
    userId: USER_A,
    summaryId: old.id,
    content: 'Dismissed ten days ago.',
    status: 'dismissed',
    dismissedAt: new Date(now - 10 * DAY_MS),
  });
  db.seedSuggestion({
    userId: USER_A,
    summaryId: old.id,
    content: 'Dismissed forty days ago.',
    status: 'dismissed',
    dismissedAt: new Date(now - 40 * DAY_MS),
  });
  const model = fakeModel(summaryJson([]));

  await send(postCurrentJournalSummary, { db, model });

  const promptText = model.calls[0].messages.map((m) => m.content).join('\n');
  assert.match(promptText, /Dismissed ten days ago\./);
  assert.doesNotMatch(promptText, /Dismissed forty days ago\./);
});

test('suggestions on an old week\'s summary are not returned for the current week', async () => {
  const db = memoryCompassDb();
  const old = db.seedSummary({ userId: USER_A, weekStart: '2020-01-06' });
  db.seedSuggestion({ userId: USER_A, summaryId: old.id, content: 'Old leftover.' });
  db.seedSummary({ userId: USER_A, weekStart: getWeekBounds(new Date()).weekStart });

  const res = await send(getCurrentJournalSummary, { db });
  assert.deepEqual(res.body.compassSuggestions, []);
});

test('a dismissed suggestion the model offers again is not shown until the cooldown ends', async () => {
  const db = memoryCompassDb();
  seedWeek(db);
  const now = Date.now();
  const old = db.seedSummary({ userId: USER_A, weekStart: '2020-01-06' });
  db.seedSuggestion({
    userId: USER_A,
    summaryId: old.id,
    content: 'Recently dismissed.',
    status: 'dismissed',
    dismissedAt: new Date(now - 10 * DAY_MS),
  });
  db.seedSuggestion({
    userId: USER_A,
    summaryId: old.id,
    content: 'Dismissed long ago.',
    status: 'dismissed',
    dismissedAt: new Date(now - 40 * DAY_MS),
  });
  const model = fakeModel(
    summaryJson([
      { action: 'add', kind: 'memory', content: 'Recently dismissed.' },
      { action: 'add', kind: 'memory', content: 'Dismissed long ago.' },
    ]),
  );

  const res = await send(postCurrentJournalSummary, { db, model });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.compassSuggestions.map((s) => s.content), ['Dismissed long ago.']);
});

test('a new generation removes the user\'s unreviewed suggestions from older weeks only', async () => {
  const USER_B = 'b0000000-0000-4000-8000-00000000000b';
  const db = memoryCompassDb();
  seedWeek(db);
  const oldA = db.seedSummary({ userId: USER_A, weekStart: '2020-01-06' });
  const oldB = db.seedSummary({ userId: USER_B, weekStart: '2020-01-06' });
  db.seedSuggestion({ userId: USER_A, summaryId: oldA.id, content: 'A old pending.' });
  db.seedSuggestion({
    userId: USER_A,
    summaryId: oldA.id,
    content: 'A old dismissed.',
    status: 'dismissed',
    dismissedAt: new Date(),
  });
  db.seedSuggestion({ userId: USER_B, summaryId: oldB.id, content: 'B old pending.' });
  const model = fakeModel(summaryJson([{ action: 'add', kind: 'memory', content: 'A new.' }]));

  const res = await send(postCurrentJournalSummary, { db, model });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(db.suggestions.map((s) => s.content).sort(), [
    'A new.',
    'A old dismissed.',
    'B old pending.',
  ]);
});

const REVISION = {
  comments: [{ section: 'summaryText', quotedText: 'You wrote about work.', note: 'Not quite.' }],
};

const FAILURES = [
  ['llm_misconfigured', 503, 'El servicio de resumen no está configurado.'],
  ['llm_timeout', 504, 'El resumen tardó demasiado en generarse.'],
  ['llm_unavailable', 502, 'No se pudo generar el resumen. Inténtalo de nuevo en unos momentos.'],
];

for (const [code, status, message] of FAILURES) {
  test(`generation, ${code}: a localized ${status}, and the journal text never reaches the logs`, async () => {
    const errorLog = mock.method(console, 'error', () => {});
    const db = memoryCompassDb();
    seedWeek(db);

    const res = await send(postCurrentJournalSummary, { db, model: failingLlm(code), locale: 'es' });

    assert.equal(res.statusCode, status);
    assert.equal(res.body.message, message);
    assert.equal(errorLog.mock.callCount(), 1);
    const [line] = errorLog.mock.calls[0].arguments;
    assert.equal(JSON.parse(line).error.code, code);
    assert.doesNotMatch(line, /building my app|rejected input/);
  });

  test(`revision, ${code}: a localized ${status}, and the summary and its one revision are kept`, async () => {
    mock.method(console, 'error', () => {});
    const db = memoryCompassDb();
    seedWeek(db);
    const model = fakeModel(summaryJson([]));
    await send(postCurrentJournalSummary, { db, model });

    const failed = await send(postCurrentJournalSummaryRevision, {
      db,
      model: failingLlm(code),
      body: REVISION,
      locale: 'es',
    });
    assert.equal(failed.statusCode, status);
    assert.equal(failed.body.message, message);

    const current = await send(getCurrentJournalSummary, { db });
    assert.equal(current.body.summary.summaryText, 'You wrote about work.');
    const retried = await send(postCurrentJournalSummaryRevision, { db, model, body: REVISION });
    assert.equal(retried.statusCode, 201);
  });
}

test('a provider failure is logged with its upstream status and where it was thrown', async () => {
  const errorLog = mock.method(console, 'error', () => {});
  const db = memoryCompassDb();
  seedWeek(db);

  await send(postCurrentJournalSummary, { db, model: failingLlm('llm_unavailable') });

  const { error } = JSON.parse(errorLog.mock.calls[0].arguments[0]);
  assert.equal(error.upstreamStatus, 422);
  assert.match(error.stack, /llm\.testHelper\.js/);
});

for (const [name, handler, body] of [
  ['generation', postCurrentJournalSummary],
  ['revision', postCurrentJournalSummaryRevision, REVISION],
]) {
  test(`${name}: when the user leaves, the model call is stopped`, async () => {
    mock.method(console, 'error', () => {});
    const db = memoryCompassDb();
    seedWeek(db);
    if (body) await send(postCurrentJournalSummary, { db, model: fakeModel(summaryJson([])) });

    let leave;
    const model = fakeLlm(({ signal }) => {
      leave();
      return signal.aborted ? new Promise(() => {}) : summaryJson([]);
    });
    const res = await send(handler, {
      db,
      model,
      body,
      onListening: (listeners) => {
        leave = listeners.close;
      },
    });

    assert.equal(model.calls[0].signal.aborted, true);
    assert.equal(res.statusCode, 504);
  });
}

test('HF_JOURNAL_SUMMARY_MODEL replaces the model that writes the summary', async (t) => {
  t.after(() => delete process.env.HF_JOURNAL_SUMMARY_MODEL);
  process.env.HF_JOURNAL_SUMMARY_MODEL = 'other/writer';
  const db = memoryCompassDb();
  seedWeek(db);
  const model = fakeModel(summaryJson([]));
  await send(postCurrentJournalSummary, { db, model });
  assert.equal(model.calls[0].model, 'other/writer');
});
