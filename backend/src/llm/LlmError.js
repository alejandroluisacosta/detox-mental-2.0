/**
 * The only error a model call raises. `code` is `llm_misconfigured`,
 * `llm_timeout` or `llm_unavailable`. It never carries the provider's message,
 * which can quote the prompt and so the user's own text; `origin` holds the
 * original error's name and codes.
 */
export class LlmError extends Error {
  constructor(code, { upstreamStatus, stack, origin } = {}) {
    super(code);
    this.name = 'LlmError';
    this.code = code;
    this.upstreamStatus = upstreamStatus;
    this.origin = origin;
    if (stack) this.stack = `${this.name}: ${code}\n${stack}`;
  }
}
