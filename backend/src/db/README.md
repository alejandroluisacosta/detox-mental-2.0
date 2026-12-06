# Detox Mental Database Schema Documentation

## Overview

This document describes the PostgreSQL database schema for the Detox Mental backend. The schema supports passwordless authentication, course management, and journal data.

## Database Technology

- **Database**: PostgreSQL
- **Primary Keys**: UUID (using `uuid-ossp` extension)
- **Timestamps**: All timestamps use `TIMESTAMP WITH TIME ZONE` for proper timezone handling
- **Deployment**: Vercel-compatible PostgreSQL instance

## Schema Design Principles

1. **Security First**: Sensitive data (magic link tokens) are hashed before storage
2. **Data Integrity**: Foreign key constraints ensure referential integrity
3. **Soft Deletion**: Users can be soft-deleted via `deleted_at` timestamp
4. **Performance**: Strategic indexes on frequently queried columns
5. **Scalability**: UUID primary keys support distributed systems

---

## Tables

### 1. `users`

Stores user account and authentication information.

**Columns:**
- `id` (UUID, PK): Unique user identifier
- `email` (VARCHAR(255), UNIQUE): User's email address (normalized: lowercase, trimmed)
- `role` (VARCHAR(50)): User role - `free`, `paid`, or `admin` (default: `free`)
- `stripe_customer_id` (VARCHAR(255)): Stripe customer identifier for payments
- `stripe_payment_intent_id` (VARCHAR(255)): Stripe payment intent reference
- `paid_at` (TIMESTAMP WITH TIME ZONE): When user completed payment
- `last_login_at` (TIMESTAMP WITH TIME ZONE): Last successful login timestamp
- `created_at` (TIMESTAMP WITH TIME ZONE): Account creation timestamp
- `updated_at` (TIMESTAMP WITH TIME ZONE): Last account update timestamp
- `deleted_at` (TIMESTAMP WITH TIME ZONE): Soft deletion timestamp (NULL = active)

**Constraints:**
- Email format validation (regex check)
- Role must be one of: `free`, `paid`, `admin`
- Email must be unique (case-insensitive)

**Indexes:**
- `idx_users_email`: Fast email lookups (excludes soft-deleted users)
- `idx_users_stripe_customer_id`: Fast Stripe customer lookups
- `idx_users_deleted_at`: Efficient soft-delete queries

**Auto-Triggers:**
- `updated_at` automatically updates on row modification

---

### 2. `magic_link_tokens`

Stores hashed magic link tokens for passwordless authentication.

**Security Note**: Raw tokens are NEVER stored in the database. Only SHA-256 hashes are persisted.

**Columns:**
- `id` (UUID, PK): Unique token identifier
- `user_id` (UUID, FK → users.id): Associated user (nullable before first login)
- `token_hash` (VARCHAR(255), UNIQUE): SHA-256 hash of the magic link token
- `expires_at` (TIMESTAMP WITH TIME ZONE): Token expiration time (15 minutes from creation)
- `used_at` (TIMESTAMP WITH TIME ZONE): When token was used (NULL = unused)
- `created_at` (TIMESTAMP WITH TIME ZONE): Token creation timestamp

**Constraints:**
- `user_id` references `users(id)` with CASCADE delete
- `token_hash` must be unique
- `used_at` must be before or equal to `expires_at`

**Indexes:**
- `idx_magic_link_tokens_token_hash`: Fast token verification lookups
- `idx_magic_link_tokens_user_id`: User-based token queries
- `idx_magic_link_tokens_expires_at`: Efficient expiration checks

**Token Lifecycle:**
1. User requests login → token generated and hashed
2. Hash stored in database with 15-minute expiration
3. User clicks magic link → token is hashed and verified
4. On successful verification → `used_at` is set, token cannot be reused

---

### 3. `course_sessions`

Stores the 15 course sessions for the Detox Mental program.

**Columns:**
- `session_id` (INTEGER, PK): Canonical session identifier (1-15)
- `title` (VARCHAR(255)): Session title
- (UI copy/content is kept in the frontend; the DB stores minimal catalog data)

**Constraints:**
- `session_id` must be positive

**Indexes:**
- (No extra indexes needed beyond the primary key)

**Seeding:**
The 15 course sessions are seeded during initial migration via `002_seed_course_sessions.sql`.

---

### 4. `user_unblocked_sessions`

Tracks which course sessions users have unblocked via unblocking codes.

**Columns:**
- `id` (UUID, PK): Unique unblocked record identifier
- `user_id` (UUID, FK → users.id): User who unblocked the session
- `session_id` (INTEGER, FK → course_sessions.session_id): Unblocked session
- `unblocked_at` (TIMESTAMP WITH TIME ZONE): When the session was unblocked

**Constraints:**
- `user_id` references `users(id)` with CASCADE delete
- `session_id` references `course_sessions(session_id)` with CASCADE delete
- `(user_id, session_id)` must be unique (prevents duplicate unblocks)

**Indexes:**
- `idx_user_unblocked_sessions_user_id`: Fast user access checks
- `idx_unlocks_session`: Session-based queries
- `idx_user_unblocked_sessions_unblocked_at`: Timeline queries

**Usage:**
When a user submits a valid unblocking code, the backend verifies it against `session_unlock_codes` and then inserts a record here to grant access to that session.

---

### 4b. `session_unlock_codes`

Stores the server-side verification data for session unblocking codes (migration `018`). Sessions without a row (session 1) are unblocked by default.

**Security Note**: Codes are never stored. `code_hash` is `HMAC-SHA256(code, MAGIC_LINK_SECRET)`. The codes are short (6 uppercase letters), so a plain hash could be brute-forced offline from a DB leak; the secret is not in the database.

**Columns:**
- `session_id` (INTEGER, PK, FK → course_sessions.session_id): Session the code unlocks
- `code_hash` (VARCHAR(255)): HMAC of the code

**Constraints:**
- `session_id` references `course_sessions(session_id)` with CASCADE delete

**Seeding:**
Populated by `backend/scripts/seedSessionUnlockCodes.js`, not by SQL. See [Seeding Unlock Codes](#seeding-unlock-codes).

---

### 5. `journal_entries`

Stores free-form journal entries for the user diary (`/journal`).

**Columns:**
- `id` (UUID, PK): Unique entry identifier
- `user_id` (UUID, FK → users.id): Author
- `content` (TEXT): Journal text
- `topics` (TEXT[]): Optional topic tags (default empty). Chosen when writing or edited later from History. Each value is either a built-in English slug (`work`, `interpersonal`, `reflection`, `wisdom`, `worries`, `meditations`, `private`) or the literal name of a user-created topic from `journal_custom_topics`.
- `created_at` (TIMESTAMP WITH TIME ZONE): When the entry was saved

**Constraints:**
- `user_id` references `users(id)` with CASCADE delete
- `content` cannot be empty (trimmed length > 0)

**Indexes:**
- `idx_journal_entries_user_id`: User-scoped retrieval
- `idx_journal_entries_created_at`: Chronological ordering (DESC)
- `idx_journal_entries_topics`: GIN index for future topic filters

---

### 6. `journal_custom_topics`

Stores per-user custom topic names for the journal composer. Built-in slugs stay in application code; this table holds only user-created names.

**Columns:**
- `id` (UUID, PK): Unique topic identifier
- `user_id` (UUID, FK → users.id): Owner
- `name` (TEXT): Display name stored as written. Read the same in every locale (unlike built-in slugs, which are translated in the UI).
- `created_at` (TIMESTAMP WITH TIME ZONE): When the topic was created

**Constraints:**
- `user_id` references `users(id)` with CASCADE delete
- Name cannot be empty after trim and cannot exceed 24 characters
- Unique per user on `LOWER(name)`

**Indexes:**
- `idx_journal_custom_topics_user_name`: Case-insensitive uniqueness per user
- `idx_journal_custom_topics_user_id`: User-scoped retrieval

Renaming a custom topic updates this row and rewrites matching values in that user's `journal_entries.topics`. It does not change `journal_weekly_summaries.main_topics`.

---

### 7. `journal_weekly_summaries`

Stores the once-per-week AI reflection generated from `journal_entries` (`/journal/summary`).

**Columns:**
- `id` (UUID, PK)
- `user_id` (UUID, FK → users.id)
- `week_start` / `week_end` (DATE): Monday–Sunday of the quota ISO week in Europe/Madrid
- `period_start` / `period_end` (TIMESTAMPTZ): UTC range of the last 7 calendar days used to select entries
- `summary_text` (TEXT): Plain weekly overview
- `main_topics` (TEXT[]): Model-derived topic labels
- `best_quote` (TEXT): Highlighted sentence from the user’s writing
- `best_quote_entry_id` (UUID, FK → journal_entries.id, nullable, ON DELETE SET NULL)
- `socratic_text` (TEXT): Challenging Socratic question/prompt
- `machiavelli_text` (TEXT, nullable): Strategic Machiavellian challenge for new summaries
- `entry_count` (INTEGER): How many entries were included
- `model_id` (TEXT, nullable): HF model that produced the row
- `locale` (TEXT): UI language used to generate the row (`en` or `es`)
- `generation_count` (INTEGER): How many successful generations produced this week’s row (starts at 1; second generation overwrites the row and increments)
- `feedback_count` (INTEGER): `0` or `1` — whether the displayed summary has used its one comment revision
- `created_at` (TIMESTAMPTZ)

**Constraints:**
- `UNIQUE (user_id, week_start)` — one summary per user per week
- `generation_count >= 1` — incremented on each successful generation; server quota is 2 per week
- `feedback_count IN (0, 1)` — reset to `0` on a fresh generation; set to `1` after a successful revise
- Non-empty checks on summary / quote / socratic text and, when present, Machiavelli text

**Indexes:**
- `idx_journal_weekly_summaries_user_created`: User history ordering

---

### 8. `journal_summary_generate_attempts`

Rolling log of generate and revise POSTs used to cap retries (3 per kind per 15 minutes). Generate retries do not consume the revise budget, so the four weekly model calls stay reachable back to back. Failed and timed-out calls count; successful quota generations and revisions also count.

**Columns:**
- `id` (UUID, PK)
- `user_id` (UUID, FK → users.id)
- `kind` (`generate` or `revise`)
- `created_at` (TIMESTAMPTZ)

**Indexes:**
- `idx_journal_summary_generate_attempts_user_kind_created`: Recent-attempt lookups by kind

---

### 9. `journal_meditation_front_matter`

Per-user front matter (title, author, introduction) for the meditations export.

**Columns:**
- `user_id` (UUID, PK, FK → users.id, ON DELETE CASCADE)
- `title` (TEXT, default `''`)
- `author_name` (TEXT, default `''`)
- `introduction` (TEXT, default `''`)
- `title_uses_default` (BOOLEAN, default `true`): Whether the title still follows the default instead of a user-chosen one (added in `017`)
- `updated_at` (TIMESTAMPTZ)

---

### 10. `compass_items`

The user's Compass: memories (stable facts about their life) and goals. Injected into the weekly summary prompt (added in `021`).

**Columns:**
- `id` (UUID, PK)
- `user_id` (UUID, FK → users.id, ON DELETE CASCADE)
- `kind` (TEXT): `memory` or `goal`
- `content` (TEXT): Plain text, non-blank, at most 200 characters
- `created_at`, `updated_at` (TIMESTAMPTZ)

**Rules enforced by the API:** at most 15 memories and 3 goals per user (the insert is conditional on the per-kind count).

**Indexes:**
- `idx_compass_items_user_kind_created`: Per-user listing by kind, oldest first

---

### 11. `compass_suggestions`

Changes to Compass suggested by a weekly summary (generate or revise). Nothing reaches `compass_items` until the user accepts (added in `021`).

**Columns:**
- `id` (UUID, PK)
- `user_id` (UUID, FK → users.id, ON DELETE CASCADE)
- `summary_id` (UUID, FK → journal_weekly_summaries.id, ON DELETE CASCADE): The summary that produced it. The summary row keeps its id across regenerate and revise.
- `action` (TEXT): `add`, `update`, or `remove`
- `kind` (TEXT): `memory` or `goal` (for update/remove, the target's kind)
- `target_item_id` (UUID, FK → compass_items.id, ON DELETE CASCADE): NULL exactly when `action = 'add'`
- `target_content` (TEXT): Snapshot of the target's text when suggested. If the item's text differs at accept time, the suggestion is stale and is dropped without being applied.
- `content` (TEXT): Suggested text; NULL exactly when `action = 'remove'`; at most 200 characters
- `status` (TEXT): `pending` or `dismissed`
- `created_at` (TIMESTAMPTZ)
- `dismissed_at` (TIMESTAMPTZ)

**Lifecycle:**
- A new generate or revise deletes all the user's `pending` rows, including older weeks' (which are never shown again), and inserts the new set (max 3).
- Accepted rows are deleted (the item is the record).
- Dismissed rows are kept for 28 days and passed to the model as "do not suggest again"; older ones are pruned on the user's next generate or revise.

**Indexes:**
- `idx_compass_suggestions_summary_status`: Pending suggestions of one summary
- `idx_compass_suggestions_user_status_dismissed`: Recently dismissed texts per user
- `idx_compass_suggestions_target_item`: Cascade when a Compass item is deleted (added in `022`)

---

## Relationships Diagram

```
users (1) ──────< (N) magic_link_tokens
  │
  ├──────< (N) user_unblocked_sessions >────── (1) course_sessions (1) ────── (0..1) session_unlock_codes
  │
  ├──────< (N) journal_entries
  │
  ├──────< (N) journal_custom_topics
  │
  ├────── (0..1) journal_meditation_front_matter
  │
  ├──────< (N) journal_weekly_summaries (1) ──────< (N) compass_suggestions
  │
  ├──────< (N) compass_items (1) ──────< (0..N) compass_suggestions (update/remove targets)
  │
  └──────< (N) journal_summary_generate_attempts
```

---

## Key Design Decisions

### 1. UUID Primary Keys
- **Why**: Better for distributed systems, no sequential ID leakage
- **Trade-off**: Slightly larger storage than BIGSERIAL, but negligible for this scale

### 2. Soft Deletion for Users
- **Why**: Preserve data integrity for related records, audit trail
- **Implementation**: `deleted_at` timestamp (NULL = active user)
- **Query Pattern**: Always filter `WHERE deleted_at IS NULL` for active users

### 3. Token Hash Storage
- **Why**: Security best practice - raw tokens never persisted
- **Algorithm**: SHA-256 hashing before storage
- **Verification**: Hash incoming token and compare with stored hash

### 4. Cascade Deletes
- **Why**: Automatic cleanup of related data when parent is deleted
- **Applied to**:
  - User deletion → cascades to tokens, unblocked sessions, and journal data
  - Session deletion → cascades to unblock records

### 5. Timestamp Best Practices
- **All timestamps** use `TIMESTAMP WITH TIME ZONE`
- **Why**: Proper timezone handling for global users
- **Auto-update**: `users.updated_at` via trigger function

### 6. Index Strategy
- **Email lookups**: Frequent for authentication → indexed
- **Token verification**: Critical path → indexed on `token_hash`
- **User relations**: Common queries → indexed on foreign keys
- **Chronological queries**: `created_at` DESC for recent-first ordering

---

## Running Migrations

Migrations are applied by a runner (`src/db/migrate.js`, CLI in `scripts/migrate.js`) that records each applied file in a `schema_migrations` table and runs only files not yet recorded. Each file runs in its own transaction; a failure rolls that file back and stops the run.

- **Connection:** the runner connects to `MIGRATION_DATABASE_URL`, else `DATABASE_URL_UNPOOLED`, else `DATABASE_URL`, and refuses a pooled (`-pooler`) host. Its advisory lock belongs to one Postgres session, and a transaction-mode pooler can run the lock and the unlock on different sessions, leaking the lock. The app itself keeps using the pooled `DATABASE_URL`.
- **Local:** `npm run dev` applies pending migrations before starting. `npm run migrate` does the same on demand. If your local `DATABASE_URL` is pooled, add `MIGRATION_DATABASE_URL` to `.env`.
- **Production:** the Vercel build runs `npm run migrate:vercel`, which migrates only when `VERCEL_ENV=production`. A failed migration fails the build, so the previous deployment stays live. `MIGRATION_DATABASE_URL` must be available to the Production build.
- **Preview deployments never migrate.** A preview that depends on a new migration runs against a schema without it.
- **Rolling back a deployment does not roll back the schema.** Promoting an older deployment leaves later migrations applied, which is another reason migrations must stay backward-compatible. Undo a schema change with a new migration.
- **Concurrency and locks:** runs serialize on an advisory lock; a run waits up to 60s for it, then fails with an error. Each file runs with `lock_timeout = 5s`, so DDL blocked by live traffic fails (and rolls back) instead of stalling queries on that table.
- **Adding a migration:** add the next numbered file, named `NNN_lower_snake_case.sql`. Keep it backward-compatible with the code currently deployed (add first, drop in a later release), because the migration runs just before the new code goes live. The runner refuses invalid names, two files with the same number (e.g. two branches both adding `023_*`), and an applied file missing from disk (renaming an applied file would otherwise re-run it). If a pending file sorts before the newest applied one, it is applied with a warning; renumber it if that was not intended.
- **First run on a database migrated by hand:** run `node scripts/migrate.js --baseline <NNN>` once, where `<NNN>` is the last migration already applied. It records files through `<NNN>` without executing them and refuses to run if `schema_migrations` already has entries.
- **Seed scripts** (e.g. `seedSessionUnlockCodes.js`) are not migrations and are still run by hand.

The manual `\i` instructions below are the history of how migrations `001`–`022` were applied before the runner existed. Do not use them for new migrations.

### Apply Schema Migration
```sql
-- Run in PostgreSQL
\i backend/src/db/migrations/001_initial_schema.sql
```

### Seed Course Sessions
```sql
-- Run after schema migration
\i backend/src/db/migrations/002_seed_course_sessions.sql
```

### Journal Entries
```sql
-- Run after schema migration
\i backend/src/db/migrations/003_journal_entries.sql
```

### Journal Weekly Summaries
```sql
-- Run after journal_entries migration
\i backend/src/db/migrations/004_journal_weekly_summaries.sql
```

### Machiavelli Journal Summary Challenge
```sql
-- Run after the journal_weekly_summaries migration
\i backend/src/db/migrations/005_journal_summary_machiavelli.sql
```

### Journal Summary Locale
```sql
-- Run after the Machiavelli summary migration
\i backend/src/db/migrations/006_journal_summary_locale.sql
```

### Journal Topic Slugs
```sql
-- Run after the journal summary locale migration
\i backend/src/db/migrations/007_journal_topic_slugs.sql
```

### Journal Custom Topics
```sql
-- Run after the journal topic slugs migration
\i backend/src/db/migrations/008_journal_custom_topics.sql
```

### Journal Summary Generation Count
```sql
-- Run after the journal custom topics migration
\i backend/src/db/migrations/009_journal_summary_generation_count.sql
```

### Journal Summary Generate Attempts
```sql
-- Run after the generation count migration
\i backend/src/db/migrations/010_journal_summary_generate_attempts.sql
```

### Drop Unused Thought Tables
```sql
-- Run after generate-attempts migration. Drops unused CBT tables from 001.
\i backend/src/db/migrations/011_drop_unused_thought_tables.sql
```

### Journal Summary Feedback Count
```sql
-- Run after the unused-thought-tables migration
\i backend/src/db/migrations/012_journal_summary_feedback_count.sql
```

### Journal Summary Attempt Kind
```sql
-- Run after the feedback-count migration. Separates generate and revise retry budgets.
\i backend/src/db/migrations/013_journal_summary_attempt_kind.sql
```

### Blog Posts
```sql
-- Run after the summary attempt-kind migration. Dropped again by 020.
\i backend/src/db/migrations/014_blog_posts.sql
```

### Blog Category Rename
```sql
-- Run after the blog posts migration
\i backend/src/db/migrations/015_blog_category_personal.sql
```

### Journal Meditation Front Matter
```sql
-- Run after 015_blog_category_personal.sql
\i backend/src/db/migrations/016_journal_meditation_front_matter.sql
```

The schema for `journal_meditation_front_matter` still needs this manual `\i` apply on each database that has not run `016` yet.

### Journal Meditation Title Default Flag
```sql
-- Run after 016_journal_meditation_front_matter.sql
\i backend/src/db/migrations/017_journal_meditation_title_uses_default.sql
```

### Session Unlock Codes
```sql
-- Run after 002_seed_course_sessions.sql (references course_sessions)
\i backend/src/db/migrations/018_session_unlock_codes.sql
```

This creates an empty table. Run the seed script below before unblocking will work.

### Seeding Unlock Codes

`session_unlock_codes` is seeded with a Node script, not SQL, because each stored value is an HMAC keyed with `MAGIC_LINK_SECRET`. A hash generated in one environment is invalid in another that uses a different secret.

Run it once per environment (local, preprod, prod), after migration `018`:

```bash
cd backend
node scripts/seedSessionUnlockCodes.js
```

The script uses that environment's `DATABASE_URL` and `MAGIC_LINK_SECRET`, loaded from `backend/.env` or from variables set inline:

```bash
DATABASE_URL='<target db url>' MAGIC_LINK_SECRET='<target secret>' node scripts/seedSessionUnlockCodes.js
```

Notes:
- `MAGIC_LINK_SECRET` must be the same value the deployed backend uses for that environment (e.g. the one configured in Vercel). Otherwise every code is rejected.
- The script connects directly to the database; it does not go through the deployed backend.
- It upserts, so it is safe to re-run. Re-run it after rotating `MAGIC_LINK_SECRET` or changing a code in the script.
- Double-check which database `DATABASE_URL` points at before running; the script writes to it.

### Drop Blog Posts
```sql
-- Removes the unused blog_posts table created by 014.
\i backend/src/db/migrations/020_drop_blog_posts.sql
```

### Compass
```sql
-- Memories and goals for the weekly summary, plus the changes it suggests.
\i backend/src/db/migrations/021_compass.sql

-- Index for the cascade from a Compass item to its suggestions.
\i backend/src/db/migrations/022_compass_suggestions_target_index.sql
```

### Verify Migration Success
```sql
-- Check all tables created
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- Verify course sessions seeded
SELECT COUNT(*) FROM course_sessions; -- Should return 15

-- Verify unlock codes seeded (after running the seed script)
SELECT COUNT(*) FROM session_unlock_codes; -- Should return 14 (session 1 has no code)

-- Check all indexes
SELECT indexname, tablename
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;
```

---

## Query Examples

### Active Users Only
```sql
SELECT * FROM users WHERE deleted_at IS NULL;
```

### Check User Access to Session
```sql
SELECT EXISTS(
    SELECT 1
    FROM user_unblocked_sessions
    WHERE user_id = $1 AND session_id = $2
);
```

### Cleanup Expired Tokens (Maintenance Query)
```sql
DELETE FROM magic_link_tokens
WHERE expires_at < NOW() - INTERVAL '1 day';
```

---

## Security Considerations

1. **Token Storage**: Only hashes stored, never plaintext
2. **Email Enumeration Prevention**: Return generic success even if email doesn't exist
3. **Token Expiration**: 15-minute window enforced at database level
4. **One-Time Use**: `used_at` prevents token reuse
5. **Soft Deletion**: Prevents accidental data loss
6. **Foreign Key Cascades**: Automatic cleanup prevents orphaned records

---

## Performance Optimization

### Recommended Indexes (Already Applied)
- All foreign keys are indexed
- Frequently filtered columns (`email`, `token_hash`) are indexed
- Partial indexes exclude irrelevant rows (e.g., `deleted_at IS NULL`)

### Query Optimization Tips
1. Always filter soft-deleted users: `WHERE deleted_at IS NULL`
2. Use prepared statements to prevent SQL injection
3. Limit result sets with `LIMIT` clauses
4. Use `EXISTS` instead of `COUNT(*)` for boolean checks

---

## Future Extensions

Potential schema additions (not yet implemented):

1. **Session Management Table**: Track active JWT sessions for revocation
2. **Audit Log Table**: Track sensitive operations for compliance
3. **User Preferences Table**: Store UI/UX preferences
4. **Session Progress Table**: Track completion status of course sessions

---

## Maintenance Scripts

### Clean Up Expired Tokens (Run Periodically)
```sql
-- Delete tokens older than 24 hours
DELETE FROM magic_link_tokens
WHERE expires_at < NOW() - INTERVAL '1 day';
```

### Database Health Check
```sql
-- Table sizes
SELECT
    schemaname,
    tablename,
    pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

---

## Support

For questions or issues related to the database schema, please refer to:
- **Architecture Document**: `architecture.md`
- **Project Issues**: GitHub repository issues
- **Database Documentation**: PostgreSQL official docs

---

**Last Updated**: September 2026
**Schema Version**: 020
**Seed Version**: 002

Course sessions are seeded by `002_seed_course_sessions.sql`. Unlock codes are seeded by `backend/scripts/seedSessionUnlockCodes.js` (see above).
