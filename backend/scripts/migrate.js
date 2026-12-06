/**
 * Applies pending SQL migrations over a direct connection:
 * MIGRATION_DATABASE_URL, else DATABASE_URL_UNPOOLED, else DATABASE_URL.
 * Refuses a pooled (`-pooler`) host; see resolveMigrationUrl.
 *
 *   node scripts/migrate.js                  apply pending migrations
 *   node scripts/migrate.js --baseline 022   mark files through 022 as applied
 *                                            without running them (once per
 *                                            database migrated by hand before)
 */
// Must load before db.js: ES imports are hoisted, and the pool reads
// DATABASE_URL when it is constructed.
import 'dotenv/config';
import { createPool } from '../src/db/db.js';
import { runMigrations, baselineMigrations, resolveMigrationUrl } from '../src/db/migrate.js';

const args = process.argv.slice(2);
const baselineIndex = args.indexOf('--baseline');

let db;
try {
  const url = resolveMigrationUrl();
  console.log(`Target database host: ${new URL(url).host}`);
  db = createPool(url);
  if (baselineIndex === -1) {
    await runMigrations({ db });
  } else {
    const upTo = args[baselineIndex + 1];
    if (!/^\d{3}$/.test(upTo ?? '')) throw new Error('--baseline needs a 3-digit number, e.g. 022');
    await baselineMigrations({ db, upTo });
  }
} catch (error) {
  console.error(`Migration run failed: ${error.message || error.code || error}`);
  process.exitCode = 1;
} finally {
  await db?.end();
}
