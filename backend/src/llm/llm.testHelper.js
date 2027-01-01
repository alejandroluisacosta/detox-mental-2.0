import { createLlm } from './llm.js';

/**
 * The real port over a scripted provider, so it fails the way production does:
 * same codes, same timeout, same dropped message. `answer(call, n)` returns the
 * reply text or throws; `calls` holds what reached the provider.
 */
export const fakeLlm = (answer, { isConfigured = () => true, timeoutMs } = {}) => {
  const calls = [];
  const { complete } = createLlm({
    timeoutMs,
    adapter: {
      isConfigured,
      complete: async (call) => {
        calls.push(call);
        return { text: await answer(call, calls.length) };
      },
    },
  });
  return { complete, calls };
};

// The timer keeps the process alive: AbortSignal.timeout does not.
const hangsUntilAborted = ({ signal }) =>
  new Promise((_, reject) => {
    const keepAlive = setTimeout(() => {}, 60_000);
    signal.addEventListener('abort', () => {
      clearTimeout(keepAlive);
      reject(signal.reason);
    });
  });

const LLM_FAILURES = {
  llm_misconfigured: () => fakeLlm(() => '', { isConfigured: () => false }),
  llm_timeout: () =>
    fakeLlm(hangsUntilAborted, { timeoutMs: 5 }),
  // Providers quote the rejected input in their message.
  llm_unavailable: () =>
    fakeLlm(({ messages }) => {
      throw Object.assign(new Error(`rejected input: ${JSON.stringify(messages)}`), {
        upstreamStatus: 422,
      });
    }),
};

export const failingLlm = (code) => LLM_FAILURES[code]();
