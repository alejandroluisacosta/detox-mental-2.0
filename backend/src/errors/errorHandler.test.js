import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { AppError, failsWith } from './AppError.js';
import { errorHandler } from './errorHandler.js';
import { logError } from './logError.js';

let logged;
beforeEach(() => {
  logged = [];
  for (const method of ['error', 'warn']) {
    mock.method(console, method, (line) => logged.push(JSON.parse(line)));
  }
});
afterEach(() => mock.restoreAll());

const request = async (handler, { path = '/thing', locale = 'en' } = {}) => {
  const app = express();
  app.get(['/thing', '/thing/:id'], handler);
  app.use(errorHandler);
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      headers: { 'accept-language': locale },
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
};

test('an unknown error is a generic JSON 500 without internals', async () => {
  const res = await request(async () => {
    throw new Error('connect ECONNREFUSED secret-host:5432');
  });

  assert.equal(res.status, 500);
  assert.deepEqual(res.body, {
    code: 'internal_error',
    message: 'Internal server error.',
  });
});

test('an AppError answers with its status, code and localized message', async () => {
  const handler = async () => {
    throw new AppError(400, 'tooManyTopics', { values: { max: 3 } });
  };

  assert.deepEqual(await request(handler), {
    status: 400,
    body: { code: 'too_many_topics', message: 'You can select up to 3 topics per entry.' },
  });
  assert.deepEqual((await request(handler, { locale: 'es' })).body, {
    code: 'too_many_topics',
    message: 'Puedes seleccionar hasta 3 temas por entrada.',
  });
});

test("an upstream error's own 4xx status is not passed on to the client", async () => {
  const res = await request(async () => {
    throw Object.assign(new Error('No such customer: cus_1'), { status: 404, statusCode: 404 });
  });
  assert.equal(res.status, 500);
  assert.equal(res.body.code, 'internal_error');
});

test('failsWith replaces unexpected errors only, never an AppError', async () => {
  const unexpected = await request(
    failsWith('saveFailed', async () => {
      throw new Error('db down');
    }),
  );
  assert.equal(unexpected.status, 500);
  assert.equal(unexpected.body.message, 'Could not save the entry.');

  const expected = await request(
    failsWith('saveFailed', async () => {
      throw new AppError(404, 'entryNotFound');
    }),
  );
  assert.equal(expected.status, 404);
  assert.equal(expected.body.message, 'Entry not found.');
});

test('a failed request is one log line with its cause, and shares a request id with earlier lines', async () => {
  await request(
    failsWith('saveFailed', async (req) => {
      logError(req, 'side_task_failed', new Error('ignored'));
      throw Object.assign(new Error('db down'), { code: '57P01', detail: 'private entry text' });
    }),
    { path: '/thing/entry-id-42?token=login-secret' },
  );

  assert.deepEqual(logged.map((line) => line.event), ['side_task_failed', 'request_failed']);
  const [side, failure] = logged;
  assert.ok(failure.requestId);
  assert.equal(side.requestId, failure.requestId);
  assert.equal(failure.status, 500);
  assert.equal(failure.error.code, '57P01');
  assert.match(failure.error.stack, /db down/);
  assert.doesNotMatch(JSON.stringify(logged), /login-secret|private entry text|entry-id-42/);
});

test('two requests get different request ids', async () => {
  const fail = async () => {
    throw new Error('db down');
  };
  await request(fail);
  await request(fail);
  assert.notEqual(logged[0].requestId, logged[1].requestId);
});

test('a rejected request and a feature switched off on purpose write nothing to the log', async () => {
  await request(async () => {
    throw new AppError(409, 'topicNameDuplicate', { cause: new Error('duplicate key') });
  });
  await request(async () => {
    throw new AppError(503, 'firstReflectionUnavailable');
  });
  assert.deepEqual(logged, []);
});
