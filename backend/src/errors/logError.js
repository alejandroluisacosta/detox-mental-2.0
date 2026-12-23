import { randomUUID } from 'node:crypto';

const describe = (err) => ({
  name: err?.name,
  code: err?.code,
  stack: err?.stack,
});

/**
 * Writes one JSON line. Every line of a request shares its `requestId`.
 * The query string is left out because `/auth/verify` carries the login token
 * there, and only name, code and stack of the error are logged because provider
 * and database errors can carry journal text in their other fields.
 */
export const logError = (req, event, err, { level = 'error', ...fields } = {}) => {
  req.id ??= randomUUID();
  console[level](
    JSON.stringify({
      level,
      event,
      requestId: req.id,
      method: req.method,
      path: (req.originalUrl ?? req.url)?.split('?')[0],
      ...fields,
      ...(err && { error: describe(err) }),
    }),
  );
};
