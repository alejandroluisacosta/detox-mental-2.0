import { randomUUID } from 'node:crypto';

const describe = (err) => ({
  name: err.name,
  code: err.code,
  upstreamStatus: err.upstreamStatus,
  stack: err.stack,
});

/**
 * A loggable copy of an error raised while calling a model. Its message, which
 * also opens the stack, can quote the prompt and so the user's own text.
 */
export const withoutMessage = (err) => ({
  name: err?.name,
  code: err?.code,
  upstreamStatus: err?.httpResponse?.status,
  stack: err?.stack
    ?.split('\n')
    .filter((line) => /^\s+at .+:\d+:\d+\)?$/.test(line))
    .join('\n'),
});

/**
 * Writes one JSON line. Every line of a request shares its `requestId`.
 * The query string is left out because `/auth/verify` carries the login token
 * there, and the error's extra fields (a database `detail`, a provider request)
 * because they can carry journal text. Its message is logged: pass a model
 * call's error through `withoutMessage` first.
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
