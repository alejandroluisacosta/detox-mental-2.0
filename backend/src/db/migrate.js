import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from './db.js';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// Arbitrary constant shared by every runner so concurrent runs queue up.
const ADVISORY_LOCK_KEY = 727_001;
const MIGRATION_FILENAME = /^\d{3}_[a-z0-9_]+\.sql$/;

/**
 * Picks the connection string migrations run over. The advisory lock is held
 * by one Postgres session, so it needs a direct connection: behind a
 * transaction-mode pooler (Neon's `-pooler` host) the lock and unlock can land
 * on different server sessions and the lock leaks.
 */
export function resolveMigrationUrl(env = process.env) {
  const url = env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  if (!url) {
    throw new Error('No database URL: set MIGRATION_DATABASE_URL (or DATABASE_URL_UNPOOLED / DATABASE_URL)');
  }
  if (new URL(url).hostname.includes('-pooler')) {
    throw new Error(
      'Refusing to migrate through a pooled connection (host contains "-pooler"). ' +
        'Set MIGRATION_DATABASE_URL to the direct (unpooled) connection string.',
    );
  }
  return url;
}

function listMigrationFiles(dir) {
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  const invalid = files.filter((name) => !MIGRATION_FILENAME.test(name));
  if (invalid.length > 0) {
    throw new Error(`Invalid migration filename(s): ${invalid.join(', ')} (expected NNN_lower_snake_case.sql)`);
  }

  const byNumber = new Map();
  for (const name of files) {
    const number = name.slice(0, 3);
    byNumber.set(number, [...(byNumber.get(number) ?? []), name]);
  }
  const duplicates = [...byNumber.values()].filter((names) => names.length > 1);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate migration numbers: ${duplicates.map((names) => names.join(' and ')).join('; ')}`);
  }

  return files;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function acquireLock(client, { lockWaitMs, lockRetryMs }) {
  const deadline = Date.now() + lockWaitMs;
  for (;;) {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [ADVISORY_LOCK_KEY]);
    if (rows[0].locked) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `Could not acquire the migration lock (key ${ADVISORY_LOCK_KEY}) within ${lockWaitMs / 1000}s. ` +
          'Another migration run may be in progress, or a stale session still holds it ' +
          '(check pg_locks where locktype = \'advisory\').',
      );
    }
    await sleep(lockRetryMs);
  }
}

async function withLock(db, lockOptions, work) {
  const client = await db.connect();
  try {
    await acquireLock(client, lockOptions);
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          filename TEXT PRIMARY KEY,
          applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
        )
      `);
      return await work(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

// lock_timeout makes DDL that waits on a table lock held by live traffic fail
// fast instead of queueing every later query on that table behind it.
async function withTransaction(client, work) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    const result = await work();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function readApplied(client) {
  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  return new Set(rows.map((row) => row.filename));
}

/**
 * Applies every migration file that is not yet recorded in `schema_migrations`,
 * in filename order. Each file runs in its own transaction together with its
 * tracking row, so a failure leaves that file fully unapplied and stops the run.
 * Returns the filenames applied.
 */
export async function runMigrations({
  db = pool,
  dir = MIGRATIONS_DIR,
  log = console.log,
  lockWaitMs = 60_000,
  lockRetryMs = 1_000,
} = {}) {
  const files = listMigrationFiles(dir);
  return withLock(db, { lockWaitMs, lockRetryMs }, async (client) => {
    const applied = await readApplied(client);

    const missing = [...applied].filter((name) => !files.includes(name)).sort();
    if (missing.length > 0) {
      throw new Error(
        `Applied migration(s) missing from disk: ${missing.join(', ')}. ` +
          'Was an applied file renamed or deleted? Restore it instead of re-running it under a new name.',
      );
    }

    const pending = files.filter((name) => !applied.has(name));
    const newestApplied = [...applied].sort().at(-1);
    for (const name of pending.filter((name) => newestApplied && name < newestApplied)) {
      log(`Warning: ${name} sorts before already-applied ${newestApplied}; applying it out of order`);
    }

    const done = [];
    for (const name of pending) {
      const sql = fs.readFileSync(path.join(dir, name), 'utf8');
      log(`Applying ${name}`);
      await withTransaction(client, async () => {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [name]);
      });
      done.push(name);
    }

    if (done.length === 0) log('No pending migrations');
    return done;
  });
}

/**
 * Records every file numbered up to and including `upTo` (e.g. "021") as
 * applied without executing it. For databases migrated by hand before the
 * runner existed. Refuses to run once the database tracks any migration.
 */
export async function baselineMigrations({
  db = pool,
  dir = MIGRATIONS_DIR,
  upTo,
  log = console.log,
  lockWaitMs = 60_000,
  lockRetryMs = 1_000,
}) {
  const files = listMigrationFiles(dir);
  return withLock(db, { lockWaitMs, lockRetryMs }, async (client) => {
    const cutoff = files.findIndex((name) => name.startsWith(`${upTo}_`));
    if (cutoff === -1) throw new Error(`No migration file numbered ${upTo}`);

    if ((await readApplied(client)).size > 0) {
      throw new Error('schema_migrations already has entries; refusing to baseline');
    }

    const baselined = files.slice(0, cutoff + 1);
    await withTransaction(client, async () => {
      for (const name of baselined) {
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [name]);
      }
    });
    log(`Baselined ${baselined.length} migrations through ${baselined.at(-1)}`);
    return baselined;
  });
}
