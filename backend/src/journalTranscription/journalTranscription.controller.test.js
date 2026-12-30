import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { runHandler } from '../errors/runHandler.testHelper.js';
import { postJournalTranscription } from './journalTranscription.controller.js';
import { failingLlm, fakeLlm } from '../llm/llm.testHelper.js';
import { memoryRateLimitDb } from '../rateLimit/rateLimit.testDb.js';

const PNG_BUFFER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const DAY_MS = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-10-01T12:00:00.000Z');

const makeRes = () => ({
  statusCode: null,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

beforeEach(() => mock.method(console, 'log', () => {}));
afterEach(() => mock.restoreAll());

const makeHarness = ({ llm = fakeLlm(() => 'texto') } = {}) => {
  const db = memoryRateLimitDb();
  const { calls } = llm;

  const send = async ({ userId, file = { buffer: PNG_BUFFER, mimetype: 'image/png' }, locale = 'en', dbOverride } = {}) => {
    const req = {
      user: { id: userId },
      file,
      headers: { 'accept-language': locale },
      db: dbOverride ?? db,
      llm,
    };
    const res = makeRes();
    await runHandler(postJournalTranscription, req, res);
    return res;
  };

  return { db, calls, send };
};

test('a user gets 3 transcriptions per day; the 4th is a localized 429 with no model call', async () => {
  const { calls, send } = makeHarness();

  for (let i = 0; i < 3; i += 1) {
    const res = await send({ userId: 'user-a', locale: 'es' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { text: 'Texto' });
  }

  const blocked = await send({ userId: 'user-a', locale: 'es' });
  assert.equal(blocked.statusCode, 429);
  assert.match(blocked.body.message, /límite de transcripciones/);
  assert.equal(calls.length, 3);
});

test('the 429 message is English when the locale is English', async () => {
  const { send } = makeHarness();
  for (let i = 0; i < 3; i += 1) await send({ userId: 'user-a', locale: 'en' });

  const blocked = await send({ userId: 'user-a', locale: 'en' });
  assert.equal(blocked.statusCode, 429);
  assert.match(blocked.body.message, /transcription limit/);
});

test("one user's usage does not block another user", async () => {
  const { send } = makeHarness();
  for (let i = 0; i < 4; i += 1) await send({ userId: 'user-a' });

  const res = await send({ userId: 'user-b' });
  assert.equal(res.statusCode, 200);
});

test('invalid uploads return 400 and do not consume the allowance', async () => {
  const { calls, send } = makeHarness();

  const invalidFiles = [
    null,
    { buffer: Buffer.alloc(0), mimetype: 'image/png' },
    { buffer: PNG_BUFFER, mimetype: 'application/pdf' },
    { buffer: Buffer.from('not an image at all'), mimetype: 'image/png' },
  ];
  for (let i = 0; i < 5; i += 1) {
    const res = await send({ userId: 'user-a', file: invalidFiles[i % invalidFiles.length] });
    assert.equal(res.statusCode, 400);
  }

  for (let i = 0; i < 3; i += 1) {
    const res = await send({ userId: 'user-a' });
    assert.equal(res.statusCode, 200);
  }
  assert.equal(calls.length, 3);
});

test('a request without an image is a 400 in the language of the request', async () => {
  const { send } = makeHarness();
  const res = await send({ userId: 'user-a', file: null, locale: 'es' });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, {
    code: 'missing_image',
    message: 'No se recibió ninguna imagen.',
  });
});

test('a database error fails closed: 429, no model call, and the cause is logged', async (t) => {
  const errorLog = mock.method(console, 'error', () => {});
  t.after(() => mock.restoreAll());
  const { calls, send } = makeHarness();
  const brokenDb = {
    query: async () => {
      throw new Error('db down');
    },
  };

  const res = await send({ userId: 'user-a', dbOverride: brokenDb });
  assert.equal(res.statusCode, 429);
  assert.equal(calls.length, 0);

  assert.equal(errorLog.mock.callCount(), 1);
  assert.match(JSON.parse(errorLog.mock.calls[0].arguments[0]).error.stack, /db down/);
});

test('the allowance returns once 24 hours have passed', async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: T0 });
  const { send } = makeHarness();

  for (let i = 0; i < 3; i += 1) await send({ userId: 'user-a' });
  assert.equal((await send({ userId: 'user-a' })).statusCode, 429);

  mock.timers.setTime(T0.getTime() + DAY_MS + 1000);
  assert.equal((await send({ userId: 'user-a' })).statusCode, 200);
});

test('the model receives the uploaded image', async () => {
  const { calls, send } = makeHarness();
  await send({ userId: 'user-a' });
  assert.ok(
    JSON.stringify(calls[0].messages).includes(
      `data:image/png;base64,${PNG_BUFFER.toString('base64')}`,
    ),
  );
});

test('HF_JOURNAL_VISION_MODEL replaces the model that reads the image', async (t) => {
  t.after(() => delete process.env.HF_JOURNAL_VISION_MODEL);
  process.env.HF_JOURNAL_VISION_MODEL = 'other/vision';
  const { calls, send } = makeHarness();
  await send({ userId: 'user-a' });
  assert.equal(calls[0].model, 'other/vision');
});

test('an image the model reads no text in is a 422', async () => {
  const { send } = makeHarness({ llm: fakeLlm(() => '') });
  const res = await send({ userId: 'user-a' });
  assert.equal(res.statusCode, 422);
  assert.equal(res.body.code, 'image_unreadable');
});

for (const code of ['llm_misconfigured', 'llm_timeout', 'llm_unavailable']) {
  test(`${code} is a localized 502, and the image never reaches the logs`, async () => {
    const errorLog = mock.method(console, 'error', () => {});
    const { send } = makeHarness({ llm: failingLlm(code) });

    const res = await send({ userId: 'user-a', locale: 'es' });

    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.body, {
      code: 'transcribe_failed',
      message: 'No se pudo transcribir la imagen.',
    });
    // Node's MockTimers warning can land here too, so keep only our JSON lines.
    const lines = errorLog.mock.calls
      .map((call) => String(call.arguments[0]))
      .filter((text) => text.startsWith('{'));
    assert.equal(lines.length, 1);
    const [line] = lines;
    assert.equal(JSON.parse(line).error.code, code);
    assert.ok(!line.includes(PNG_BUFFER.toString('base64')));
  });
}
