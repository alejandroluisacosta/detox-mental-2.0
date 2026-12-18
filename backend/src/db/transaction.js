/**
 * Run `fn` inside a transaction on one client. A db without `connect`
 * (a single client) runs the statements on itself. `fn` may return
 * `{ rollback: true, ... }` to roll back without throwing.
 */
export const withTransaction = async (db, fn) => {
  const client = typeof db.connect === 'function' ? await db.connect() : db;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query(result?.rollback ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    if (client !== db) client.release?.();
  }
};
