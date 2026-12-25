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
Throw `AppError` for an expected failure. Wrap the controller in `failsWith` when
an unexpected one needs that endpoint's own message instead of the generic 500. `errorHandler` sends
`{ code, message }` and writes the log line.

```javascript
// BAD
try { ... } catch (err) { return res.status(500).json({ message: err.message }); }
// GOOD
export const deleteEntry = failsWith('deleteFailed', async (req, res) => {
  ...
  if (!deletedId) throw new AppError(404, 'entryNotFound');
});
```

Catch locally only when that changes behavior (a fallback, failing closed).
Then log with `logError(req, event, err)`. A model call's error can quote the
prompt: pass it through `withoutMessage` before logging it or using it as `cause`.

## Additional constraints

- Onboarding chat stays stateless; do not add server-held chat session state
  without an explicit decision.
- Migrations are applied by the runner (`npm run migrate`; automatic on
  `npm run dev` and in the production Vercel build; see
  `backend/src/db/README.md`). Handoffs that add a migration must name the file
  and note that the schema was checked. Migrations must stay backward-compatible
  with the currently deployed code.
