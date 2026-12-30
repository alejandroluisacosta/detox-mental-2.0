import { test, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.MAGIC_LINK_SECRET = 'test-secret';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
// The Stripe and Resend clients are built at import time and demand a key.
process.env.STRIPE_SECRET_KEY ??= 'sk_test_placeholder';
process.env.RESEND_API_KEY ??= 're_test_placeholder';
// index.js starts its own server unless it believes it is on Vercel.
const originalVercel = process.env.VERCEL;
process.env.VERCEL = '1';
const { default: app } = await import('./index.js');
if (originalVercel === undefined) delete process.env.VERCEL;
else process.env.VERCEL = originalVercel;

let server;
let logged;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});
after(() => server.close());

beforeEach(() => {
  logged = [];
  for (const method of ['error', 'warn']) {
    mock.method(console, method, (...args) => logged.push(args.map(String).join(' ')));
  }
});
afterEach(() => mock.restoreAll());

const request = async (path, { method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method,
    body,
    headers: { 'accept-language': 'en', 'content-type': 'application/json', ...headers },
  });
  const text = await res.text();
  assert.match(res.headers.get('content-type'), /application\/json/, text);
  return { status: res.status, body: JSON.parse(text), text };
};

test('a chat failure is a JSON 500 that does not echo the internal error', async () => {
  const res = await request('/chat', {
    method: 'POST',
    body: JSON.stringify({ message: 'hi', sessionState: { state: 'BOGUS_STATE' } }),
  });

  assert.equal(res.status, 500);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'message']);
  assert.equal(res.body.code, 'internal_error');
  assert.doesNotMatch(res.text, /BOGUS_STATE|No handler/);
  assert.equal(logged.length, 1);
  assert.doesNotMatch(logged[0], /BOGUS_STATE/);
});

test('malformed JSON is a JSON 400, and the private text in it reaches neither response nor logs', async () => {
  const res = await request('/journal/first-reflection', {
    method: 'POST',
    body: 'dear diary, a secret',
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'invalid_request');
  assert.doesNotMatch(res.text, /dear|SyntaxError/);
  assert.deepEqual(logged, []);
});

test('an oversized body keeps its 413', async () => {
  const res = await request('/chat', {
    method: 'POST',
    body: JSON.stringify({ message: 'x'.repeat(200_000) }),
  });
  assert.equal(res.status, 413);
  assert.equal(res.body.code, 'invalid_request');
});

test('a malformed URL escape is a JSON 400', async () => {
  const res = await request('/auth/me/journal-entries/%E0%A4%A', { method: 'DELETE' });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'invalid_request');
});

test('an unknown route is a localized JSON 404', async () => {
  const res = await request('/nope', { headers: { 'accept-language': 'es' } });
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { code: 'not_found', message: 'No encontrado.' });
});

test('a request without a session is a 401 with the shared shape', async () => {
  const res = await request('/auth/me');
  assert.equal(res.status, 401);
  assert.deepEqual(res.body, { code: 'unauthorized', message: 'Unauthorized.' });
});

test('a badly signed Stripe webhook is a 400 that does not echo the Stripe error', async () => {
  const res = await request('/stripe/webhook', {
    method: 'POST',
    body: '{}',
    headers: { 'stripe-signature': 'nope' },
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, {
    code: 'webhook_signature_invalid',
    message: 'Webhook signature verification failed.',
  });
});
