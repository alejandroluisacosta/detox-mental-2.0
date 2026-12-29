import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./ownerReview.js', import.meta.url));

const git = (cwd, ...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8' },
  ).trim();

const commitFiles = (repo, files) => {
  for (const [path, content] of Object.entries(files)) {
    const target = join(repo, path);
    if (content === null) {
      rmSync(target);
    } else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }
  git(repo, 'add', '--all');
  git(repo, 'commit', '--quiet', '--allow-empty', '--message', 'change');
  return git(repo, 'rev-parse', 'HEAD');
};

/**
 * Runs the script on a pull request that turns `before` into `after` (null
 * deletes a file). `mainAfter` lands on the base branch after the PR branched.
 */
const review = ({ before = {}, after, mainAfter }) => {
  const repo = mkdtempSync(join(tmpdir(), 'owner-review-'));
  try {
    git(repo, 'init', '--quiet', '--initial-branch=main');
    let base = commitFiles(repo, before);
    git(repo, 'checkout', '--quiet', '-b', 'pr');
    const head = commitFiles(repo, after);
    git(repo, 'checkout', '--quiet', 'main');
    if (mainAfter) base = commitFiles(repo, mainAfter);

    const summaryPath = join(repo, 'summary.md');
    const { status, stderr } = spawnSync(process.execPath, [SCRIPT, base, head], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
    });
    assert.equal(stderr, '');
    return { status, summary: readFileSync(summaryPath, 'utf8') };
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
};

const assertFlagged = (change, path, reason) => {
  const { status, summary } = review(change);
  assert.equal(status, 1, summary);
  const line = summary.split('\n').find((text) => text.includes(`\`${path}\``));
  assert.ok(line?.includes(reason), `expected ${path} flagged for "${reason}" in:\n${summary}`);
};

const assertClear = (change) => {
  const { status, summary } = review(change);
  assert.equal(status, 0, summary);
};

for (const [path, reason] of [
  ['backend/src/auth/jwt.js', 'Auth core'],
  ['backend/src/stripe/stripe.service.js', 'Payments'],
  ['backend/src/rateLimit/limits.js', 'Rate limits and cost'],
  ['backend/src/db/db.js', 'Database machinery'],
  ['backend/scripts/migrate.js', 'Database machinery'],
  ['backend/src/index.js', 'Entry points'],
  ['backend/api/chat.js', 'Entry points'],
  ['.github/workflows/ci.yml', 'Deploy, CI, env'],
  ['.github/scripts/ownerReview.js', 'Deploy, CI, env'],
  ['frontend/vercel.json', 'Deploy, CI, env'],
  ['backend/.env.production', 'Deploy, CI, env'],
  ['AGENTS.md', 'Agent rules'],
  ['frontend/AGENTS.md', 'Agent rules'],
]) {
  test(`editing ${path} is flagged as ${reason}`, () => {
    assertFlagged({ before: { [path]: 'old\n' }, after: { [path]: 'new\n' } }, path, reason);
  });
}

test('deleting a file in a flagged folder is flagged', () => {
  const path = 'backend/src/auth/jwt.js';
  assertFlagged({ before: { [path]: 'code\n' }, after: { [path]: null } }, path, 'Auth core');
});

test('renaming a file out of a flagged folder is flagged', () => {
  const path = 'backend/src/auth/jwt.js';
  assertFlagged(
    { before: { [path]: 'code\n' }, after: { [path]: null, 'backend/src/shared/jwt.js': 'code\n' } },
    path,
    'Auth core',
  );
});

test('renaming a file into a flagged folder is flagged', () => {
  const path = 'backend/src/auth/jwt.js';
  assertFlagged(
    {
      before: { 'backend/src/shared/jwt.js': 'code\n' },
      after: { 'backend/src/shared/jwt.js': null, [path]: 'code\n' },
    },
    path,
    'Auth core',
  );
});

test('a path with spaces and accents is still flagged', () => {
  const path = 'backend/src/auth/sesión nueva.js';
  assertFlagged({ after: { [path]: 'code\n' } }, path, 'Auth core');
});

test('the summary lists only the flagged files', () => {
  const { summary } = review({
    after: {
      'backend/src/auth/jwt.js': 'code\n',
      'AGENTS.md': 'rules\n',
      'frontend/src/App.jsx': 'code\n',
    },
  });
  assert.match(summary, /jwt\.js/);
  assert.match(summary, /AGENTS\.md/);
  assert.doesNotMatch(summary, /App\.jsx/);
});

test('frontend, copy and glossary changes stay clear', () => {
  assertClear({
    after: { 'frontend/src/App.jsx': 'code\n', 'frontend/src/i18n/es.js': 'hola\n', 'GLOSSARY.md': 'term\n' },
  });
});

for (const path of [
  'backend/src/auth/auth.middleware.test.js',
  'backend/src/auth/Login.test.jsx',
  'backend/src/rateLimit/rateLimit.testDb.js',
  'backend/src/stripe/README.md',
]) {
  test(`editing ${path} stays clear`, () => {
    assertClear({
      before: { [path]: 'requireAuth\n' },
      after: { [path]: 'DELETE FROM users\n' },
    });
  });
}

test('changes that landed on the base branch after the PR started are not blamed on the PR', () => {
  assertClear({
    after: { 'frontend/src/App.jsx': 'code\n' },
    mainAfter: { 'backend/src/auth/jwt.js': 'code\n' },
  });
});

const ROUTES = 'backend/src/auth/auth.routes.js';
const EXISTING_ROUTES = "router.get('/me', requireAuth, me);\n";

test('removing requireAuth from a route is flagged', () => {
  assertFlagged(
    { before: { [ROUTES]: EXISTING_ROUTES }, after: { [ROUTES]: "router.get('/me', me);\n" } },
    ROUTES,
    'Route protection',
  );
});

test('deleting a backend file that used requireAuth is flagged', () => {
  const path = 'backend/src/compass/compass.routes.js';
  assertFlagged({ before: { [path]: EXISTING_ROUTES }, after: { [path]: null } }, path, 'Route protection');
});

test('removing a requireAuth line from a file git treats as binary is flagged', () => {
  assertFlagged(
    { before: { [ROUTES]: `\0${EXISTING_ROUTES}` }, after: { [ROUTES]: '\0' } },
    ROUTES,
    'Route protection',
  );
});

test('a new table and a new requireAuth route stay clear', () => {
  assertClear({
    before: { [ROUTES]: EXISTING_ROUTES },
    after: {
      [ROUTES]: `${EXISTING_ROUTES}router.get('/me/goals', requireAuth, getGoals);\n`,
      'backend/src/goals/goals.service.js': 'SELECT * FROM goals WHERE user_id = $1\n',
      'backend/src/db/migrations/024_goals.sql': `
        CREATE TABLE goals (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL,
          owner_id INTEGER REFERENCES users(user_id) ON UPDATE SET NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TRIGGER goals_updated BEFORE UPDATE ON goals
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
        ALTER TABLE users ADD COLUMN goal_count INTEGER;`,
    },
  });
});

const MIGRATION = 'backend/src/db/migrations/024_change.sql';

test('editing an existing migration is flagged', () => {
  assertFlagged(
    { before: { [MIGRATION]: 'CREATE TABLE a (id INT);\n' }, after: { [MIGRATION]: 'CREATE TABLE b (id INT);\n' } },
    MIGRATION,
    'Existing data',
  );
});

test('deleting an existing migration is flagged', () => {
  assertFlagged(
    { before: { [MIGRATION]: 'CREATE TABLE a (id INT);\n' }, after: { [MIGRATION]: null } },
    MIGRATION,
    'Existing data',
  );
});

test('renaming an existing migration is flagged', () => {
  const sql = 'CREATE TABLE a (id INT);\n';
  assertFlagged(
    { before: { [MIGRATION]: sql }, after: { [MIGRATION]: null, 'backend/src/db/migrations/025_change.sql': sql } },
    MIGRATION,
    'Existing data',
  );
});

for (const sql of [
  'DROP TABLE goals;',
  'truncate goals;',
  'DELETE\n  FROM goals;',
  "UPDATE goals SET title = '';",
  "UPDATE ONLY public.goals AS g\nSET title = '';",
  "UPDATE goals -- every row\nSET title = '';",
  "INSERT INTO goals VALUES (1) ON CONFLICT (id) DO UPDATE SET title = '';",
  "MERGE INTO goals USING seed ON seed.id = goals.id WHEN MATCHED THEN UPDATE SET title = '';",
  "UPDATE año SET title = '';",
  `UPDATE goals AS "my goals" SET title = '';`,
  'ALTER TABLE goals RENAME TO aims;',
  'ALTER TABLE goals ALTER COLUMN title TYPE TEXT;',
  'ALTER TABLE goals ALTER title SET NOT NULL;',
]) {
  test(`a new migration with ${JSON.stringify(sql)} is flagged`, () => {
    assertFlagged({ after: { [MIGRATION]: sql } }, MIGRATION, 'Existing data');
  });
}

const SERVICE = 'backend/src/compass/compass.service.js';

test('adding a DELETE FROM query to the backend is flagged', () => {
  assertFlagged({ after: { [SERVICE]: 'db.query(`delete from items`)\n' } }, SERVICE, 'Deletes data');
});

test('editing around or removing an existing DELETE FROM query stays clear', () => {
  assertClear({
    before: { [SERVICE]: 'DELETE FROM items\nold\n', 'backend/src/a.service.js': 'DELETE FROM a\n' },
    after: { [SERVICE]: 'DELETE FROM items\nnew\n', 'backend/src/a.service.js': '\n' },
  });
});

const PACKAGE = 'backend/package.json';
const manifest = (fields) => JSON.stringify(fields, null, 2);
const bump = (from, to) => ({
  before: { [PACKAGE]: manifest({ dependencies: { pg: from } }) },
  after: { [PACKAGE]: manifest({ dependencies: { pg: to } }) },
});

test('adding a dependency is flagged', () => {
  assertFlagged(
    {
      before: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' } }) },
      after: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' }, devDependencies: { nodemon: '^3.0.0' } }) },
    },
    PACKAGE,
    'Dependencies',
  );
});

test('a new package.json with dependencies is flagged', () => {
  assertFlagged({ after: { [PACKAGE]: manifest({ dependencies: { pg: '8.0.0' } }) } }, PACKAGE, 'Dependencies');
});

for (const [from, to] of [
  ['^8.20.0', '^9.0.0'],
  ['~9.9.9', '10.0.0'],
  ['^8.0.0', 'github:someone/pg'],
  ['^8.0.0', '^8.0.0 || ^9.0.0'],
  ['^8.0.0', '*'],
]) {
  test(`changing a dependency from ${from} to ${to} is flagged`, () => {
    assertFlagged(bump(from, to), PACKAGE, 'Dependencies');
  });
}

test('a major bump is flagged when another section keeps the old version', () => {
  assertFlagged(
    {
      before: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' }, devDependencies: { pg: '^8.0.0' } }) },
      after: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' }, devDependencies: { pg: '^9.0.0' } }) },
    },
    PACKAGE,
    'Dependencies',
  );
});

test('moving a dependency between sections stays clear', () => {
  assertClear({
    before: { [PACKAGE]: manifest({ devDependencies: { pg: '^8.0.0' } }) },
    after: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' } }) },
  });
});

for (const [from, to] of [
  ['^8.20.0', '^8.21.0'],
  ['8.20.0', '8.20.1'],
  ['^8.0', '^8.1'],
  ['8', '8.x'],
]) {
  test(`changing a dependency from ${from} to ${to} stays clear`, () => {
    assertClear(bump(from, to));
  });
}

test('scripts, removed dependencies and lockfile-only updates stay clear', () => {
  assertClear({
    before: {
      [PACKAGE]: manifest({ scripts: { test: 'a' }, dependencies: { pg: '^8.0.0', cors: '^2.0.0' } }),
      'backend/package-lock.json': '{"lockfileVersion": 2}',
    },
    after: {
      [PACKAGE]: manifest({ scripts: { test: 'b' }, dependencies: { pg: '^8.0.0' } }),
      'backend/package-lock.json': '{"lockfileVersion": 3}',
    },
  });
});

test('deleting a package.json stays clear', () => {
  assertClear({ before: { [PACKAGE]: manifest({ dependencies: { pg: '^8.0.0' } }) }, after: { [PACKAGE]: null } });
});
