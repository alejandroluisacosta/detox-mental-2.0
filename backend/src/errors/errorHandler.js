import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import { AppError } from './AppError.js';
import { logError } from './logError.js';

// `expose` marks the errors Express's body parsers raise for bad client input;
// the router raises a URIError for a malformed path escape. A bare 4xx `status`
// is not enough: provider SDK errors carry the upstream's status too.
const isBadRequest = (err) =>
  (err?.expose === true && err.status >= 400 && err.status < 500) ||
  (err instanceof URIError && err.status === 400);

const toAppError = (err) => {
  if (err instanceof AppError) return err;
  if (isBadRequest(err)) {
    // A JSON parse error quotes the request body, so only its type is kept.
    return new AppError(err.status, 'invalidRequest', {
      cause: { name: err.name, code: err.type },
    });
  }
  return new AppError(500, 'internalError', { cause: err });
};

export const notFoundHandler = () => {
  throw new AppError(404, 'notFound');
};

// Express recognizes error middleware by its four parameters.
export const errorHandler = (err, req, res, next) => {
  const appError = toAppError(err);
  const { status, code, messageKey, values, cause } = appError;

  logError(req, 'request_failed', cause, {
    level: status >= 500 ? 'error' : 'warn',
    status,
    code,
  });

  if (res.headersSent) return next(err);
  return res.status(status).json({
    code,
    message: journalMessage(localeFromRequest(req), messageKey, values),
  });
};
