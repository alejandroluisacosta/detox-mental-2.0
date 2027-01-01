# Backend Invariants

## 1. Never trust a client-supplied user ID
Protected controllers read `req.user.id`, populated by `requireAuth`.

```javascript
// BAD
const entries = await listEntries(req.body.userId);
// GOOD
const entries = await listEntries(req.user.id);
```

## 2. SQL must be parameterized
Use `$1`, `$2`. Never interpolate values into a SQL string.

## 3. The JWT lives only in the HTTP-only cookie
Never return it in a response body. Use `COOKIE_OPTIONS` from
`backend/src/auth/jwt.js`; do not hand-roll cookie flags.

## 4. Layering
Route declares path and middleware. Controller validates input and picks
status codes. Service owns SQL and maps rows to camelCase. No SQL outside
services.

## 5. Migrations are append-only
Add a new numbered file in `backend/src/db/migrations/`. Never edit an
applied one.

## 6. Throw errors; never build an error response
ESLint rejects `res.status(4xx/5xx)` and `console.error`: throw `AppError` and
log with `logError`. What it cannot check:

- Wrap the controller in `failsWith` when an unexpected error needs that
  endpoint's own message instead of the generic 500.
- Catch locally only when that changes behavior (a fallback, failing closed).
- An error raised while handling a model's reply can quote the user's text: pass
  it through `withoutMessage` before logging it or using it as `cause`. An
  `LlmError` never carries that text, but shares those `catch` blocks.

## 7. Call a model through the LLM port
Only `src/llm/huggingFace.adapter.js` may import a model provider's SDK; ESLint
rejects `@huggingface/*` anywhere else. A service takes `llm = defaultLlm`, a
controller passes `llm: req.llm`, and each call names its `feature`. Tests pass
`fakeLlm` or `failingLlm` from `src/llm/llm.testHelper.js`.

## Additional constraints

- Onboarding chat stays stateless; do not add server-held chat session state
  without an explicit decision.
- Migrations are applied by the runner (`npm run migrate`; automatic on
  `npm run dev` and in the production Vercel build; see
  `backend/src/db/README.md`). Handoffs that add a migration must name the file
  and note that the schema was checked. Migrations must stay backward-compatible
  with the currently deployed code.
