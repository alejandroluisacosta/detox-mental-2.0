import { LlmError } from './LlmError.js';
import { huggingFaceAdapter } from './huggingFace.adapter.js';
import { withoutMessage } from '../errors/logError.js';

// Below the 60 s Vercel limit, so the app still answers when a model hangs.
const LLM_TIMEOUT_MS = 45_000;

const rejectOnAbort = (signal) =>
  new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

/**
 * The port every feature calls a language model through (ADR 0020).
 * An adapter is `{ isConfigured(), complete(request) -> { text, usage? } }`.
 */
export const createLlm = ({ adapter, timeoutMs = LLM_TIMEOUT_MS }) => {
  const request = async ({ messages, model, maxTokens, temperature, signal }) => {
    if (!adapter.isConfigured()) throw new LlmError('llm_misconfigured');

    const timeout = AbortSignal.timeout(timeoutMs);
    const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      abortSignal.throwIfAborted();
      return await Promise.race([
        adapter.complete({ messages, model, maxTokens, temperature, signal: abortSignal }),
        rejectOnAbort(abortSignal),
      ]);
    } catch (err) {
      if (abortSignal.aborted) throw new LlmError('llm_timeout');
      const { upstreamStatus, stack } = withoutMessage(err);
      throw new LlmError('llm_unavailable', { upstreamStatus, stack });
    }
  };

  return {
    /** @throws {LlmError} */
    async complete({ feature, ...call }) {
      const startedAt = performance.now();
      const logCall = (fields) =>
        console.log(
          JSON.stringify({
            event: 'llm_call',
            feature,
            model: call.model,
            latencyMs: Math.round(performance.now() - startedAt),
            ...fields,
          }),
        );

      try {
        const { text, usage } = await request(call);
        logCall({ outcome: 'ok', usage });
        return { text, usage };
      } catch (err) {
        logCall({ outcome: call.signal?.aborted ? 'aborted' : err.code });
        throw err;
      }
    },
  };
};

export const defaultLlm = createLlm({ adapter: huggingFaceAdapter });
