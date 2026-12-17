/**
 * Runs `fn(client)` inside BEGIN/COMMIT, rolling back if it throws. Works with a
 * pool (checks out one client) or with any `{ query }` object such as a test db.
 */
export const withTransaction = async (db, fn) => {
  const client = typeof db.connect === 'function' ? await db.connect() : db;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    if (client !== db) client.release?.();
  }
};
