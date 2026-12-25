import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMigrations, baselineMigrations, resolveMigrationUrl } from './migrate.js';

// One session per connect(). Migration bodies use `CREATE TABLE x;`,
// `ALTER TABLE x;` (waits forever on a busy table without lock_timeout) and `FAIL;`.
function createFakeDb() {
  const state = {
    hasTrackingTable: false,
    applied: new Set(),
    tables: new Set(),
    busyTables: new Set(),
    lockOwner: null,
    openClients: 0,
    executedStatements: [],
  };
  let nextSessionId = 1;

  function createClient() {
    const session = { id: nextSessionId++, snapshot: null, lockTimeout: false };

    function query(text) {
      if (/pg_try_advisory_lock/.test(text)) {
        const locked = state.lockOwner === null || state.lockOwner === session.id;
        if (locked) state.lockOwner = session.id;
        return { rows: [{ locked }] };
      }
      if (/pg_advisory_unlock/.test(text)) {
        const unlocked = state.lockOwner === session.id;
        if (unlocked) state.lockOwner = null;
        return { rows: [{ unlocked }] };
      }
      if (/^CREATE TABLE IF NOT EXISTS schema_migrations/i.test(text)) {
        state.hasTrackingTable = true;
        return { rows: [] };
      }
      if (/^SELECT filename FROM schema_migrations/i.test(text)) {
        assert.ok(state.hasTrackingTable, 'schema_migrations must exist before it is read');
        return { rows: [...state.applied].map((filename) => ({ filename })) };
      }
      if (/^SET LOCAL lock_timeout/i.test(text)) {
        if (session.snapshot) session.lockTimeout = true;
        return { rows: [] };
      }
      if (/^BEGIN/i.test(text)) {
        session.snapshot = { applied: new Set(state.applied), tables: new Set(state.tables) };
        return { rows: [] };
      }
      if (/^COMMIT/i.test(text)) {
        session.snapshot = null;
        session.lockTimeout = false;
        return { rows: [] };
      }
      if (/^ROLLBACK/i.test(text)) {
        state.applied = session.snapshot.applied;
        state.tables = session.snapshot.tables;
        session.snapshot = null;
        session.lockTimeout = false;
        return { rows: [] };
      }
      throw new Error(`unexpected statement: ${text}`);
    }

    function runMigrationStatement(statement) {
      state.executedStatements.push(statement);
      if (/^FAIL$/i.test(statement)) throw new Error('migration failed');
      const [verb, , table] = statement.split(/\s+/);
      if (/^ALTER$/i.test(verb)) {
        if (!state.tables.has(table)) throw new Error(`relation "${table}" does not exist`);
        if (state.busyTables.has(table)) {
          if (session.lockTimeout) throw new Error('canceling statement due to lock timeout');
          return new Promise(() => {});
        }
        return null;
      }
      if (state.tables.has(table)) throw new Error(`relation "${table}" already exists`);
      state.tables.add(table);
      return null;
    }

    return {
      async query(sql, params) {
        const text = sql.trim();
        if (/^INSERT INTO schema_migrations/i.test(text)) {
          const [filename] = params;
          if (state.applied.has(filename)) {
            throw new Error('duplicate key value violates unique constraint');
          }
          state.applied.add(filename);
          return { rows: [] };
        }
        const migrationStatements = text
          .split(';')
          .map((s) => s.trim())
          .filter((s) => /^((CREATE|ALTER) TABLE \w+|FAIL)$/i.test(s));
        if (migrationStatements.length > 0) {
          assert.ok(session.snapshot, 'migration SQL must run inside a transaction');
          for (const statement of migrationStatements) {
            const pending = runMigrationStatement(statement);
            if (pending) await pending;
          }
          return { rows: [] };
        }
        return query(text);
      },
      release() {
        state.openClients -= 1;
      },
    };
  }

  const db = {
    async connect() {
      state.openClients += 1;
      return createClient();
    },
  };

  return { db, state };
}

function writeMigrations(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
  for (const [name, sql] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), sql);
  }
  return dir;
}

const silent = () => {};

test('applies pending migrations in filename order and records them', async () => {
  const dir = writeMigrations({
    '002_b.sql': 'CREATE TABLE b;',
    '001_a.sql': 'CREATE TABLE a;',
    '003_c.sql': 'CREATE TABLE c;',
  });
  const { db, state } = createFakeDb();

  const applied = await runMigrations({ db, dir, log: silent });

  assert.deepEqual(applied, ['001_a.sql', '002_b.sql', '003_c.sql']);
  assert.deepEqual(state.executedStatements, ['CREATE TABLE a', 'CREATE TABLE b', 'CREATE TABLE c']);
  assert.deepEqual([...state.applied].sort(), applied);
});

test('a second run applies nothing and does not re-execute applied files', async () => {
  const dir = writeMigrations({ '001_a.sql': 'CREATE TABLE a;' });
  const { db, state } = createFakeDb();
  await runMigrations({ db, dir, log: silent });

  const applied = await runMigrations({ db, dir, log: silent });

  assert.deepEqual(applied, []);
  assert.equal(state.executedStatements.length, 1);
});

test('only files added since the last run are executed', async () => {
  const dir = writeMigrations({ '001_a.sql': 'CREATE TABLE a;' });
  const { db } = createFakeDb();
  await runMigrations({ db, dir, log: silent });
  fs.writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b;');

  const applied = await runMigrations({ db, dir, log: silent });

  assert.deepEqual(applied, ['002_b.sql']);
});

test('a failing migration rolls back, stops the run, and releases the lock', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_bad.sql': 'CREATE TABLE half_done; FAIL;',
    '003_c.sql': 'CREATE TABLE c;',
  });
  const { db, state } = createFakeDb();

  await assert.rejects(runMigrations({ db, dir, log: silent }), /migration failed/);

  assert.deepEqual([...state.applied], ['001_a.sql']);
  assert.ok(state.tables.has('a'));
  assert.ok(!state.tables.has('half_done'), 'partial changes must be rolled back');
  assert.ok(!state.tables.has('c'), 'later migrations must not run');
  assert.equal(state.lockOwner, null);
  assert.equal(state.openClients, 0);
});

test('after a failure is fixed, the next run resumes at the failed file', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_bad.sql': 'FAIL;',
  });
  const { db } = createFakeDb();
  await assert.rejects(runMigrations({ db, dir, log: silent }));
  fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE b;');

  const applied = await runMigrations({ db, dir, log: silent });

  assert.deepEqual(applied, ['002_bad.sql']);
});

test('baseline records files up to the given number without executing them', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_b.sql': 'CREATE TABLE b;',
    '003_c.sql': 'CREATE TABLE c;',
  });
  const { db, state } = createFakeDb();

  const baselined = await baselineMigrations({ db, dir, upTo: '002', log: silent });

  assert.deepEqual(baselined, ['001_a.sql', '002_b.sql']);
  assert.equal(state.executedStatements.length, 0);
  assert.equal(state.lockOwner, null);
  assert.equal(state.openClients, 0);

  const applied = await runMigrations({ db, dir, log: silent });
  assert.deepEqual(applied, ['003_c.sql']);
});

test('baseline refuses to run on a database that already tracks migrations', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_b.sql': 'CREATE TABLE b;',
  });
  const { db, state } = createFakeDb();
  await runMigrations({ db, dir, log: silent });

  await assert.rejects(baselineMigrations({ db, dir, upTo: '002', log: silent }), /already/i);
  assert.equal(state.lockOwner, null);
});

test('baseline rejects a number that matches no migration file', async () => {
  const dir = writeMigrations({ '001_a.sql': 'CREATE TABLE a;' });
  const { db, state } = createFakeDb();

  await assert.rejects(baselineMigrations({ db, dir, upTo: '999', log: silent }), /999/);
  assert.equal(state.applied.size, 0);
});

test('concurrent runs apply each migration exactly once', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_b.sql': 'CREATE TABLE b;',
  });
  const { db, state } = createFakeDb();
  const options = { db, dir, log: silent, lockRetryMs: 1 };

  const [first, second] = await Promise.all([runMigrations(options), runMigrations(options)]);

  assert.deepEqual([...first, ...second].sort(), ['001_a.sql', '002_b.sql']);
  assert.deepEqual(state.executedStatements, ['CREATE TABLE a', 'CREATE TABLE b']);
  assert.equal(state.lockOwner, null);
  assert.equal(state.openClients, 0);
});

test('gives up with a clear error when another session holds the lock', async () => {
  const dir = writeMigrations({ '001_a.sql': 'CREATE TABLE a;' });
  const { db, state } = createFakeDb();
  state.lockOwner = 'stale session';

  await assert.rejects(
    runMigrations({ db, dir, log: silent, lockWaitMs: 20, lockRetryMs: 5 }),
    /could not acquire the migration lock/i,
  );

  assert.equal(state.executedStatements.length, 0);
  assert.equal(state.lockOwner, 'stale session');
  assert.equal(state.openClients, 0);
});

test('a migration blocked by a table lock times out and rolls back instead of hanging', { timeout: 2000 }, async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_alter.sql': 'CREATE TABLE side_effect; ALTER TABLE a;',
  });
  const { db, state } = createFakeDb();
  await runMigrations({ db, dir: writeMigrations({ '001_a.sql': 'CREATE TABLE a;' }), log: silent });
  state.busyTables.add('a');

  await assert.rejects(runMigrations({ db, dir, log: silent }), /lock timeout/);

  assert.deepEqual([...state.applied], ['001_a.sql']);
  assert.ok(!state.tables.has('side_effect'));
  assert.equal(state.lockOwner, null);
});

test('refuses a migration filename that breaks the naming pattern', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002-Add-B.sql': 'CREATE TABLE b;',
  });
  const { db, state } = createFakeDb();

  await assert.rejects(runMigrations({ db, dir, log: silent }), /002-Add-B\.sql/);
  assert.equal(state.executedStatements.length, 0);
});

test('refuses two migration files with the same number', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_from_branch_one.sql': 'CREATE TABLE b;',
    '002_from_branch_two.sql': 'CREATE TABLE c;',
  });
  const { db, state } = createFakeDb();

  await assert.rejects(
    runMigrations({ db, dir, log: silent }),
    /002_from_branch_one\.sql.*002_from_branch_two\.sql/,
  );
  assert.equal(state.executedStatements.length, 0);
});

test('outside production, warns about another branch\'s applied migration and still applies pending files', async () => {
  const { db, state } = createFakeDb();
  const otherBranch = writeMigrations({ '001_a.sql': 'CREATE TABLE a;', '002_other_branch.sql': 'CREATE TABLE b;' });
  await runMigrations({ db, dir: otherBranch, log: silent });
  const thisBranch = writeMigrations({ '001_a.sql': 'CREATE TABLE a;', '003_c.sql': 'CREATE TABLE c;' });
  const messages = [];

  const applied = await runMigrations({ db, dir: thisBranch, env: {}, log: (message) => messages.push(message) });

  assert.deepEqual(applied, ['003_c.sql']);
  assert.ok(state.applied.has('002_other_branch.sql'), 'the other branch\'s record must survive');
  assert.ok(
    messages.some((message) => /warning/i.test(message) && message.includes('002_other_branch.sql')),
    `expected a missing-file warning, got: ${messages.join(' | ')}`,
  );
});

test('the production build refuses to run when an applied migration is missing from disk (renamed file)', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '002_b.sql': 'CREATE TABLE b;',
  });
  const { db, state } = createFakeDb();
  await runMigrations({ db, dir, log: silent });
  fs.renameSync(path.join(dir, '002_b.sql'), path.join(dir, '002_b_renamed.sql'));

  await assert.rejects(runMigrations({ db, dir, env: { VERCEL_ENV: 'production' }, log: silent }), /002_b\.sql/);
  assert.equal(state.executedStatements.length, 2);
});

test('warns but still applies a pending file that sorts before the newest applied one', async () => {
  const dir = writeMigrations({
    '001_a.sql': 'CREATE TABLE a;',
    '003_c.sql': 'CREATE TABLE c;',
  });
  const { db } = createFakeDb();
  await runMigrations({ db, dir, log: silent });
  fs.writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b;');
  const messages = [];

  const applied = await runMigrations({ db, dir, log: (message) => messages.push(message) });

  assert.deepEqual(applied, ['002_b.sql']);
  assert.ok(
    messages.some((message) => /warning/i.test(message) && message.includes('002_b.sql') && message.includes('003_c.sql')),
    `expected an out-of-order warning, got: ${messages.join(' | ')}`,
  );
});

test('migrations use a direct connection when one is configured', () => {
  const pooled = 'postgres://u:p@ep-x-pooler.eu.aws.neon.tech/db';
  const direct = 'postgres://u:p@ep-x.eu.aws.neon.tech/db';
  const local = 'postgres://postgres:postgres@localhost:5432/postgres';

  assert.equal(resolveMigrationUrl({ MIGRATION_DATABASE_URL: direct, DATABASE_URL: pooled }), direct);
  assert.equal(resolveMigrationUrl({ DATABASE_URL_UNPOOLED: direct, DATABASE_URL: pooled }), direct);
  assert.equal(resolveMigrationUrl({ DATABASE_URL: local }), local);
});

test('refuses to migrate through a pooled connection', () => {
  assert.throws(
    () => resolveMigrationUrl({ DATABASE_URL: 'postgres://u:p@ep-x-pooler.eu.aws.neon.tech/db' }),
    /pooler.*MIGRATION_DATABASE_URL/s,
  );
});

test('refuses to migrate when no database URL is configured', () => {
  assert.throws(() => resolveMigrationUrl({}), /MIGRATION_DATABASE_URL/);
});

test('an empty migration URL falls back instead of hiding DATABASE_URL', () => {
  const local = 'postgres://postgres:postgres@localhost:5432/postgres';

  assert.equal(resolveMigrationUrl({ MIGRATION_DATABASE_URL: '', DATABASE_URL: local }), local);
});

test('names the empty variable when the fallback is unusable', () => {
  assert.throws(
    () =>
      resolveMigrationUrl({
        MIGRATION_DATABASE_URL: '  ',
        DATABASE_URL: 'postgres://u:p@ep-x-pooler.eu.aws.neon.tech/db',
      }),
    /MIGRATION_DATABASE_URL is set but empty/,
  );
  assert.throws(() => resolveMigrationUrl({ MIGRATION_DATABASE_URL: '' }), /MIGRATION_DATABASE_URL is set but empty/);
});
