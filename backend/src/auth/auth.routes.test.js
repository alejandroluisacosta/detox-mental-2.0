import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';

// The router's import graph builds the Resend client, which demands a key.
process.env.RESEND_API_KEY ??= 're_test_placeholder';
const { default: router } = await import('./auth.routes.js');

const requestWithoutSession = async (path, method = 'GET') => {
  const app = express();
  app.use(cookieParser());
  app.use('/auth', router);
  const server = app.listen(0);
  try {
    const { port } = server.address();
    return await fetch(`http://127.0.0.1:${port}${path}`, { method });
  } finally {
    server.close();
  }
};

test('the journal memory endpoint rejects requests without a session', async () => {
  const res = await requestWithoutSession('/auth/me/journal-memory');
  assert.equal(res.status, 401);
});

test('the saved sources endpoint rejects requests without a session', async () => {
  const res = await requestWithoutSession('/auth/me/journal-sources?kind=book');
  assert.equal(res.status, 401);
});

test('every /me route rejects requests without a session', async () => {
  const routes = router.stack
    .filter(({ route }) => /^\/me(\/|$)/.test(route?.path))
    .flatMap(({ route }) => Object.keys(route.methods).map((method) => [method.toUpperCase(), route.path]));
  assert.ok(routes.length > 0);

  for (const [method, path] of routes) {
    const res = await requestWithoutSession(`/auth${path.replaceAll(':id', '1')}`, method);
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('the writing ideas endpoints reject requests without a session', async () => {
  for (const [method, path] of [
    ['GET', '/auth/me/writing-ideas'],
    ['POST', '/auth/me/writing-ideas'],
    ['DELETE', '/auth/me/writing-ideas/c0000000-0000-4000-8000-00000000000c'],
    ['POST', '/auth/me/writing-ideas/c0000000-0000-4000-8000-00000000000c/restore'],
    ['PATCH', '/auth/me/writing-ideas/c0000000-0000-4000-8000-00000000000c'],
  ]) {
    const res = await requestWithoutSession(path, method);
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});
