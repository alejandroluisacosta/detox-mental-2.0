---
status: proposed
date: 2026-12-30
---

# One LLM port, with the provider behind an adapter

**Decision:**  
Every language model call goes through one port, `backend/src/llm/llm.js`. Feature code may not import a model provider's SDK; only an adapter may. ESLint enforces it for `@huggingface/*`; a new provider's package must be added to that rule. Hugging Face is the first adapter (`huggingFace.adapter.js`).

The contract is `complete({ feature, model, messages, maxTokens, temperature, signal })`, which resolves to `{ text, usage? }` or throws an `LlmError` whose `code` is `llm_misconfigured`, `llm_timeout` or `llm_unavailable`. The port owns what is the same for every call: the credentials check, the 45-second timeout and abort, the error codes, dropping the provider's message (it can quote the user's text), and one log line per call with feature, model, latency, outcome and token usage. Each feature keeps its prompts, its model id, its rate limit and what the user sees when a call fails.

**Why this option was chosen:**  
Three features called Hugging Face directly, and each decided on its own about the token, timeouts and errors. Only the summaries had a timeout. Changing provider, adding a fallback model or measuring cost per feature meant editing all of them. The port is to model providers what `db.js` is to PostgreSQL: one boundary, passed as a parameter (`llm = defaultLlm`) so tests can replace it.

**Why obvious alternatives were rejected:**  
- **Keep SDK calls in each feature:** No extra layer, but every policy is written several times and drifts, as the timeouts did.  
- **Use a multi-provider library (Vercel AI SDK, LangChain):** It solves provider switching, but it is a large dependency for one kind of call, and we would still need our own place for error codes, privacy and logging.

**Downsides (accepted):**  
- One more layer between a feature and the model.  
- A feature that needs a provider-specific option, or streaming, must extend the port first.  
- One timeout applies to every feature. Onboarding and transcription, which had none, now stop after 45 seconds.
