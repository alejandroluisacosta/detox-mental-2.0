import { test, mock, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLlm } from './llm.js';

const CALL = {
  feature: 'weekly_summary',
  model: 'some/model',
  messages: [{ role: 'user', content: 'dear diary' }],
  maxTokens: 10,
  temperature: 0.5,
};

const providerAnswers = (status, body) =>
  mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );

/** A reply with the fields the SDK insists on. */
const completion = (content, usage) => ({
  id: 'reply-1',
  created: 1,
  model: CALL.model,
  choices: [{ message: { content } }],
  usage,
});

let savedToken;
beforeEach(() => {
  savedToken = process.env.HF_TOKEN;
  process.env.HF_TOKEN = 'hf_test';
  mock.method(console, 'log', () => {});
});
afterEach(() => {
  if (savedToken === undefined) delete process.env.HF_TOKEN;
  else process.env.HF_TOKEN = savedToken;
  mock.restoreAll();
});

test('Hugging Face receives the request with its limits and the token, and the reply comes back', async () => {
  const fetch = providerAnswers(
    200,
    completion('hello', { prompt_tokens: 7, completion_tokens: 2 }),
  );

  const result = await defaultLlm.complete(CALL);

  assert.deepEqual(result, { text: 'hello', usage: { inputTokens: 7, outputTokens: 2 } });
  const [, { body, headers }] = fetch.mock.calls[0].arguments;
  const { model, messages, max_tokens, temperature } = JSON.parse(body);
  assert.deepEqual(
    { model, messages, max_tokens, temperature },
    { model: CALL.model, messages: CALL.messages, max_tokens: 10, temperature: 0.5 },
  );
  assert.equal(new Headers(headers).get('authorization'), 'Bearer hf_test');
});

test('a reply without text content comes back as empty text', async () => {
  providerAnswers(200, completion(null, null));
  assert.equal((await defaultLlm.complete(CALL)).text, '');
});

test('a response with no choices is a provider failure, not an empty answer', async () => {
  providerAnswers(200, { ...completion('unused', null), choices: [] });
  await assert.rejects(defaultLlm.complete(CALL), { code: 'llm_unavailable' });
});

test('an HTTP error from Hugging Face is llm_unavailable with its status', async () => {
  providerAnswers(422, { error: 'rejected input: dear diary' });
  await assert.rejects(defaultLlm.complete(CALL), {
    code: 'llm_unavailable',
    upstreamStatus: 422,
  });
});

test('without HF_TOKEN nothing is sent and the call is llm_misconfigured', async () => {
  const fetch = providerAnswers(200, {});
  delete process.env.HF_TOKEN;
  await assert.rejects(defaultLlm.complete(CALL), { code: 'llm_misconfigured' });
  assert.equal(fetch.mock.callCount(), 0);
});
