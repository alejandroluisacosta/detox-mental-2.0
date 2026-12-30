# Detox Mental Architecture

This document describes the architecture that new work should follow. It is a
practical map of the current repository, not a list of aspirational patterns.
For detailed authentication decisions, environment variables, and historical
trade-offs, also read `ENV_SETUP.md` and the ADRs in `docs/adr/`.

## 1. Repository shape

Detox Mental is a monorepo with two independently managed JavaScript packages:

```text
detox_mental/
├── frontend/          # React + Vite single-page application
├── backend/           # Express API and PostgreSQL access
├── architecture.md    # Human architecture documentation
├── AGENTS.md          # Agent instructions (root and per-package)
├── docs/adr/          # Architecture decision records
└── ENV_SETUP.md
```

There is no root package manager configuration. Run package scripts separately
from `frontend/` and `backend/`.

## 2. Frontend

### Stack and entry points

- React 19 with JavaScript/JSX
- Vite for development and production builds
- React Router for client-side routing
- Vitest and Testing Library for tests
- ESLint for static analysis

`frontend/src/main.jsx` mounts `App`. `frontend/src/App.jsx` owns the provider
tree and route table:

```text
BrowserRouter
├── ScrollToTop
└── LocaleProvider
    └── AuthProvider
        └── JournalTopicsProvider
            ├── AuthSessionToast
            └── DemoModeProvider
                └── SessionsProvider
                    └── Routes
```

The Vite development server is configured on port `3001` in
`frontend/vite.config.js`.

### Routing and access

`/` is the module chooser (`Home`). Successful `GET /auth/verify` redirects
to `/?auth=success`. Shared account and auth routes (`/login`, `/auth/error`,
`/account`) and the journaling module (`/journal`, `/journal/history`,
`/journal/meditations`, `/journal/summary`) are reachable without onboarding.

The educational module (`/theory`, `/course`, `/session/:sessionId`,
`/instructions`, `/tests`, `/test/:testId`, `/promo`) is reachable directly.
Its entry point is `/course`, which opens a short first-visit slideshow; the
slideshow's last slide offers the guided chat with Tales at `/onboarding`,
which is optional.

Pages that require an account must check `useAuth()` or rely on a protected
backend endpoint. Authentication and authorization must always be enforced by
the backend for user-owned data.

### Source organization

- `src/Pages/<Feature>/`: route-level screens and feature-specific styles,
  helpers, loading views, and tests.
- `src/Components/<Component>/`: reusable interface components.
- `src/Context/`: application-wide React state. Add context only for state
  shared across distant screens or long-lived application flows.
- `src/api/client.js`: the common API transport (`apiFetch`), base URL, JSON
  serialization, and cookie credentials.
- `src/data/`: static product content and configuration.
- `src/utils/`: reusable pure utilities and their tests.
- `src/lib/`: small infrastructure utilities such as the toast event bus.

Keep feature-specific code with its page until reuse clearly justifies moving
it. Follow existing BEM-style CSS names and global design tokens from
`src/index.css`.

### State and API conventions

- `AuthContext` bootstraps the session through `GET /auth/me` and exposes
  `user`, `status`, `refreshUser`, and `logout`.
- `SessionsContext` combines static course content with persisted unlock state.
- `JournalTopicsContext` loads the signed-in user's custom journal topics and
  exposes create/rename helpers to the Journal composer and History topics modal.
- Local UI state stays inside its page or component.
- Use `apiFetch` for backend requests so the configured API base URL and
  HTTP-only authentication cookie are handled consistently. `apiFetch` also
  sends `Accept-Language` from the locale stored in `localStorage`
  (`appLocale`), so the first request after a reload matches the UI language.
  `LocaleProvider` owns React locale state and `document.documentElement.lang`.
- Onboarding chat is the exception: it uses `VITE_CHAT_API_URL` and sends the
  client-held conversation state with each request. Locally this targets
  Express `/chat`; production targets the stateless `/api/chat` handler.
- Check `response.ok`, parse backend error messages when useful, and expose
  loading, empty, success, and error states appropriate to the feature.
- Do not put secrets or JWTs in browser storage. The JWT is intentionally held
  in an HTTP-only cookie.

### Frontend testing

Place focused tests near the implementation as `*.test.js` or `*.test.jsx`.
Prioritize user-observable behavior and pure business logic. Avoid testing
implementation details that make harmless refactors expensive.

## 3. Backend

### Stack and entry points

- Node.js 22 with ES modules
- Express 5
- PostgreSQL through `pg` (no ORM)
- Node's built-in test runner
- ESLint

`backend/src/index.js` configures CORS, Stripe's raw webhook body, JSON parsing,
cookies, and the `/chat`, `/auth`, and `/stripe` route groups. It starts a local
server outside Vercel and exports the Express app for serverless deployment.

`backend/api/chat.js` is the stateless Vercel handler for onboarding chat. Keep
its accepted input and response shape aligned with the local Express chat path.
Do not introduce server-held chat session state without an explicit
architecture decision.

### Feature layering

Backend features are grouped by domain, for example:

```text
src/journalEntries/
├── journalEntries.controller.js  # HTTP validation and responses
└── journalEntries.service.js     # SQL and domain persistence

src/journalTopics/
├── journalTopics.controller.js   # HTTP validation and responses
├── journalTopics.service.js      # SQL for custom topics and rename rewrite
└── parseTopicName.js             # Shared name normalization and reserved-name rules
```

Journal entries are listed, created, and deleted under `/auth/me/journal-entries`.
The unfiltered list returns all of the user's entries newest first (`created_at DESC`).
`GET /auth/me/journal-entries?topic=meditations` returns only entries whose
`topics` include the built-in `meditations` slug, oldest first (`created_at ASC`).
Any other `topic` value returns **400**. Topics on an existing entry are updated with `PATCH /auth/me/journal-entries/:id`
(`{ topics }`); `content` is immutable after create.

An entry tagged `books` or `podcasts` (never both) can carry a Source. `POST`
accepts an optional `source`: `{ title, author }` with `books`, or
`{ show, episode }` with `podcasts`. Fields are trimmed and limited to 120
characters for the title or show and 80 for the author or episode. A `source`
without its topic, or with fields of the other kind, is **400**; an all-empty
`source` stores nothing. The entry and its Source are inserted in one
transaction, in `journal_entry_sources` (a podcast's show is stored in
`title`), and deleting the entry deletes its Source. A topics `PATCH` that
removes Books or Podcasts, or swaps one for the other, deletes the entry's
Source in the same transaction, and the response then carries `source: null`.
Every entry the list,
`POST`, `PATCH`, and `GET /auth/me/journal-memory` ("On this day") return has
`source`: `{ kind: 'book', title, author }`,
`{ kind: 'podcast', show, episode }` (empty fields `null`), or `null`.

`GET /auth/me/journal-sources?kind=book|podcast` lists the user's saved Sources
for the composer's dropdown. It is derived from their own `journal_entry_sources`
rows (no table of its own), newest entry first, one per title or show compared
without case or accents; the most recent spelling and author win. Books come
back as `{ kind, title, author }` and shows as `{ kind, show }`. A Source with no
title or show is left out, and deleting the last entry that used one drops it.

Custom topics are listed, created, and renamed under `/auth/me/journal-topics`.
A rename also rewrites matching strings in that user's `journal_entries.topics`.
Entry `POST`/`PATCH` topic validation accepts the built-in slugs plus the
authenticated user's custom topic names.

Weekly summaries live under `/auth/me/journal-summaries/current`.
`GET` returns the current week row, rolling entry counts, and fresh-generation
quota. `POST` creates or regenerates the week's JSON reflection (max 2 per
week). `POST /auth/me/journal-summaries/current/revise` applies user comments
to that same JSON once per displayed summary (`feedback_count`), without
consuming a fresh generation.

Use the existing layers:

1. **Route**: declares path, HTTP method, middleware, and controller.
2. **Controller**: validates request input, calls services, selects status codes,
   returns JSON, and throws `AppError` for expected failures.
3. **Service**: performs parameterized SQL or external-service operations and
   maps persistence data into API-friendly objects.

Do not place SQL in React components or frontend code. Do not trust a client
supplied user ID for user-owned resources; protected controllers use
`req.user.id`, populated by `requireAuth`.

### Errors

Every error response is `{ code, message }`: `code` is stable and meant for
code, `message` is localized from `Accept-Language` and may be shown to the user
(`login_email_required` is always Spanish, like the login page).

- `src/errors/AppError.js`: `AppError(status, messageKey, { code, values, cause })`.
  `messageKey` names an entry in `src/i18n/journalMessages.js`; `code` defaults
  to that key in snake_case. `failsWith(messageKey, handler)` turns an unexpected
  error into a 500 with the endpoint's own message.
- `src/errors/errorHandler.js` is registered last in `src/index.js`, after a JSON
  404 for unknown routes. Bad client input rejected by Express keeps its 4xx;
  anything else unknown is a generic 500. `backend/api/chat.js` runs outside
  Express and calls the same handler.
- `src/errors/logError.js` writes one JSON line per server failure, with a
  `requestId` shared by all of that request's `logError` lines. Rejected requests
  (4xx) are not logged. The URL and the error's extra fields are left out, and
  `withoutMessage` drops the message of a model call's error, because each can
  carry an id, a token or journal text.

`GET /auth/verify` is the exception: it is a browser navigation, so it redirects
to `/auth/error` instead of answering with JSON.

### Language models

Every model call goes through the port in `src/llm/llm.js` (ADR 0020):
`llm.complete({ feature, model, messages, maxTokens, temperature, signal })`
resolves to `{ text, usage? }`.

- The port checks the credentials, stops a call after 45 s or when the caller's
  `signal` aborts, and raises only `LlmError`, with `code` `llm_misconfigured`,
  `llm_timeout` or `llm_unavailable` and never the provider's message.
- It writes one `llm_call` JSON line per call: feature, model, latency, outcome,
  token usage, and for a failure the original error's name and codes. Never the prompt or the reply.
- `src/llm/huggingFace.adapter.js` is the only module that imports the provider's
  SDK; ESLint enforces it. Changing provider means writing another adapter.
- Prompts, model ids, rate limits, and what the user sees when a call fails
  belong to each feature. Services take `llm = defaultLlm`, like `db = pool`.

### Authentication

Authentication uses passwordless magic links:

1. `POST /auth/login` creates and emails a short-lived token.
2. `GET /auth/verify` validates it, creates or updates the user, issues a
   JWT in an HTTP-only cookie, and redirects to `/?auth=success`.
3. `requireAuth` validates the cookie and loads the active user from PostgreSQL.
4. `GET /auth/me` lets the SPA bootstrap authenticated user state.

Protected user resources live under `/auth/me/...` and apply `requireAuth`.
They are currently registered together in `backend/src/auth/auth.routes.js`,
even when their controllers and services belong to domains such as journal
entries or session unlocks.

Cookie-enabled CORS requires the frontend and backend environment origins to
remain aligned.

## 4. Database

PostgreSQL access is centralized in `backend/src/db/db.js` through a shared
`pg.Pool` configured by `DATABASE_URL`.

- Schema changes are raw, numbered SQL files in `backend/src/db/migrations/`.
- Add migrations; do not rewrite an already-applied migration.
- Use `snake_case` plural table names and `snake_case` columns.
- Use UUID primary keys for user-owned records unless the domain already uses a
  different stable key.
- Use `*_id` foreign keys and `*_at` timestamp names.
- Use constraints for data integrity and indexes for demonstrated query paths.
- User-owned foreign keys normally use `ON DELETE CASCADE`.
- SQL must be parameterized (`$1`, `$2`, ...) rather than interpolated.
- API responses use JavaScript-friendly camelCase, mapped in the service layer.

Migrations are applied by the runner in `backend/src/db/migrate.js`: on
`npm run dev`, on demand with `npm run migrate`, and in the production Vercel
build. It records applied files in `schema_migrations` and connects over a
direct (unpooled) URL. Migrations must stay backward-compatible with the
deployed code. See `backend/src/db/README.md`.

## 5. External services and deployment

- PostgreSQL stores users, auth tokens, progress, journal data, and summaries.
- Resend sends magic-link emails.
- Stripe provides Checkout and webhook-driven payment updates.
- Hugging Face powers onboarding, journal transcription, weekly summaries, and
  first reflections, only through the LLM port (`backend/src/llm/`).
- Frontend and backend deploy as separate Vercel projects.

Configuration belongs in environment variables described by `ENV_SETUP.md`.
Never commit `.env` files, API keys, database URLs, raw tokens, or webhook
secrets.

## 6. Change conventions

For new work:

1. Extend an existing feature module when ownership is clear.
2. Introduce a new module only when it represents a distinct domain.
3. Reuse established providers, API transport, middleware, components, and
   styles before adding abstractions.
4. Keep frontend authorization UX separate from backend authorization checks.
5. Add tests for new business rules, parsing, validation, or important user
   behavior.
6. Do not add or edit ADRs in `docs/adr/` unless the user explicitly asks.
7. Update relevant documentation when routes, environment variables, schema,
   deployment behavior, or developer commands change.
8. Keep implementation names, comments, and prompts in English. User-facing
   product copy may be Spanish, English, or both: the journaling module and
   shared chrome are bilingual with English as the default, while educational
   content remains Spanish until it is translated.
