import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createLlm } from './llm.js';

const CALL = {
  feature: 'weekly_summary',
  model: 'some/model',
  messages: [{ role: 'user', content: 'dear diary' }],
  maxTokens: 10,
  temperature: 0,
};

const setup = (t, { complete, isConfigured = () => true, timeoutMs } = {}) => {
  t.after(() => mock.restoreAll());
  const log = mock.method(console, 'log', () => {});
  const llm = createLlm({ adapter: { isConfigured, complete }, timeoutMs });
  const lines = () => log.mock.calls.map((call) => call.arguments[0]);
  return { llm, lines };
};

/** Like a provider that accepts the request and never answers. */
const hangs = () => new Promise(() => {});

test('a call returns the text and logs one line saying which feature spent what', async (t) => {
  const { llm, lines } = setup(t, {
    complete: async () => ({ text: 'hello', usage: { inputTokens: 7, outputTokens: 2 } }),
  });

  const result = await llm.complete(CALL);

  assert.equal(result.text, 'hello');
  assert.equal(lines().length, 1);
  const { latencyMs, ...line } = JSON.parse(lines()[0]);
  assert.deepEqual(line, {
    event: 'llm_call',
    feature: 'weekly_summary',
    model: 'some/model',
    outcome: 'ok',
    usage: { inputTokens: 7, outputTokens: 2 },
  });
  assert.ok(latencyMs >= 0);
});

test('without credentials the call is llm_misconfigured and the provider is never reached', async (t) => {
  let reached = false;
  const { llm, lines } = setup(t, {
    isConfigured: () => false,
    complete: async () => {
      reached = true;
      return { text: '' };
    },
  });

  await assert.rejects(llm.complete(CALL), { code: 'llm_misconfigured' });
  assert.equal(reached, false);
  assert.equal(JSON.parse(lines()[0]).outcome, 'llm_misconfigured');
});

test('a provider failure is llm_unavailable, keeps the upstream status and drops the quoted prompt', async (t) => {
  const { llm, lines } = setup(t, {
    complete: async () => {
      throw Object.assign(new Error('rejected input:\ndear diary'), { upstreamStatus: 422 });
    },
  });

  const err = await llm.complete(CALL).then(assert.fail, (e) => e);

  assert.equal(err.code, 'llm_unavailable');
  assert.equal(err.upstreamStatus, 422);
  assert.doesNotMatch(`${err.message} ${err.stack} ${err.cause}`, /dear diary/);
  assert.match(err.stack, /llm\.test\.js/);
  assert.equal(JSON.parse(lines()[0]).outcome, 'llm_unavailable');
  assert.doesNotMatch(lines()[0], /dear diary/);
});

test('the log tells a network failure from a provider rejection', async (t) => {
  const { llm, lines } = setup(t, {
    complete: async () => {
      throw new TypeError('fetch failed', {
        cause: Object.assign(new Error('getaddrinfo dear diary'), { code: 'ENOTFOUND' }),
      });
    },
  });

  await assert.rejects(llm.complete(CALL), { code: 'llm_unavailable' });

  assert.deepEqual(JSON.parse(lines()[0]).error, { name: 'TypeError', code: 'ENOTFOUND' });
  assert.doesNotMatch(lines()[0], /dear diary/);
});

test('a provider that never answers is llm_timeout, and its request is aborted', async (t) => {
  let sentSignal;
  const { llm, lines } = setup(t, {
    timeoutMs: 5,
    complete: ({ signal }) => {
      sentSignal = signal;
      return hangs();
    },
  });

  // AbortSignal.timeout does not keep the process alive on its own.
  const keepAlive = setTimeout(() => {}, 1000);
  t.after(() => clearTimeout(keepAlive));
  await assert.rejects(llm.complete(CALL), { code: 'llm_timeout' });
  assert.equal(sentSignal.aborted, true);
  assert.equal(JSON.parse(lines()[0]).outcome, 'llm_timeout');
});

test('a caller that goes away stops the call, and the log does not count it as a slow provider', async (t) => {
  const { llm, lines } = setup(t, { complete: hangs });
  const abort = new AbortController();

  const pending = llm.complete({ ...CALL, signal: abort.signal });
  abort.abort();

  await assert.rejects(pending, { code: 'llm_timeout' });
  assert.equal(JSON.parse(lines()[0]).outcome, 'aborted');
});
