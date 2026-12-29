import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [base, head] = process.argv.slice(2);

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

const EXEMPT = /(\.test\.jsx?|\.testDb\.js|(^|\/)README\.md)$/;

const PATH_RULES = [
  ['Auth core', /^backend\/src\/auth\/(?!auth\.routes\.js$)/],
  ['Payments', /^backend\/src\/stripe\//],
  ['Rate limits and cost', /^backend\/src\/rateLimit\//],
  ['Database machinery', /^backend\/(src\/db\/[^/]+\.js$|scripts\/)/],
  ['Entry points', /^backend\/(src\/index\.js$|api\/)/],
  ['Deploy, CI, env', /^\.github\/|(^|\/)(vercel\.json$|\.env[^/]*$)/],
  ['Agent rules', /(^|\/)AGENTS\.md$/],
];

// --no-renames reports a rename as a delete plus an add, so both paths are judged.
const listChanges = () => {
  const fields = git('diff', '--name-status', '--no-renames', '-z', `${base}...${head}`).split('\0');
  const changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    changes.push({ status: fields[i], path: fields[i + 1] });
  }
  return changes;
};

const mergeBase = git('merge-base', base, head).trim();
const readBefore = (path) => git('show', `${mergeBase}:${path}`);
const readAfter = (path) => git('show', `${head}:${path}`);

// --text stops a file that git considers binary from hiding its lines.
const changedLines = (path) => {
  const patch = git('--literal-pathspecs', 'diff', '--text', '--no-renames', '--unified=0', `${base}...${head}`, '--', path);
  const lines = patch.slice(patch.indexOf('\n@@')).split('\n');
  return {
    added: lines.filter((line) => line.startsWith('+')),
    removed: lines.filter((line) => line.startsWith('-')),
  };
};

const DELETE_FROM = /\bDELETE\s+FROM\b/i;

const RISKY_SQL = [
  /\b(DROP|TRUNCATE|RENAME)\b/i,
  DELETE_FROM,
  /\bALTER\s+COLUMN\b/i,
  /\bSET\s+NOT\s+NULL\b/i,
  // Needs a table name before SET, so BEFORE UPDATE triggers do not match.
  /\bUPDATE\s+(ONLY\s+)?("[^"]+"|[^\s;"])+(\s*\*)?(\s+(AS\s+)?("[^"]+"|[^\s;]+))?\s+SET\b/i,
  // Upserts and MERGE. ON UPDATE SET NULL is a foreign key rule, not a data change.
  /(?<!\bON\s+)\bUPDATE\s+SET\b/i,
];

const isRiskySql = (sql) => {
  const withoutComments = sql.replace(/--.*|\/\*[\s\S]*?\*\//g, ' ');
  return RISKY_SQL.some((pattern) => pattern.test(sql) || pattern.test(withoutComments));
};

const touchesExistingData = ({ status, path }) =>
  path.startsWith('backend/src/db/migrations/') && (status !== 'A' || isRiskySql(readAfter(path)));

const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const majorOf = (range) => Number(range.match(/^[\^~]?(\d+)(\.[\w.+-]+)?$/)?.[1]);

// A range without one clear major (a URL, `*`, `a || b`) cannot be shown to be a minor update.
const raisesMajor = (from, to) => from !== to && !(majorOf(to) <= majorOf(from));

const addsOrRaisesDependency = ({ status, path }) => {
  if (!/(^|\/)package\.json$/.test(path) || status === 'D') return false;
  const before = status === 'A' ? {} : JSON.parse(readBefore(path));
  const after = JSON.parse(readAfter(path));
  const anywhereBefore = Object.assign({}, ...SECTIONS.map((section) => before[section]));
  return SECTIONS.some((section) => {
    const previous = { ...anywhereBefore, ...before[section] };
    return Object.entries(after[section] ?? {}).some(
      ([name, range]) => !Object.hasOwn(previous, name) || raisesMajor(previous[name], range),
    );
  });
};

const reasonsFor = (change) => {
  const { path } = change;
  if (EXEMPT.test(path)) return [];
  const reasons = PATH_RULES.filter(([, pattern]) => pattern.test(path)).map(([reason]) => reason);
  if (path.startsWith('backend/')) {
    const { added, removed } = changedLines(path);
    if (removed.some((line) => line.includes('requireAuth'))) reasons.push('Route protection');
    if (path.startsWith('backend/src/') && added.some((line) => DELETE_FROM.test(line))) {
      reasons.push('Deletes data');
    }
  }
  if (touchesExistingData(change)) reasons.push('Existing data');
  if (addsOrRaisesDependency(change)) reasons.push('Dependencies');
  return reasons;
};

const flagged = listChanges()
  .map((change) => ({ path: change.path, reasons: reasonsFor(change) }))
  .filter(({ reasons }) => reasons.length > 0);

const report = flagged.length
  ? [
      '## Owner read',
      '',
      'Read these files before merging:',
      '',
      ...flagged.map(({ path, reasons }) => `- \`${path}\`: ${reasons.join('; ')}`),
    ]
  : ['## Clear', '', 'No file needs an owner read.'];
const text = `${report.join('\n')}\n`;

console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
process.exitCode = flagged.length ? 1 : 0;
