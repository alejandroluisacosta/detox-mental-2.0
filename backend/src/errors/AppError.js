const codeFromKey = (messageKey) =>
  messageKey.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/**
 * An expected failure. Throw it from a service or controller and `errorHandler`
 * sends `{ code, message }`. `code` defaults to the message key in snake_case,
 * so renaming a key changes the public code unless `code` is passed.
 * `cause` is logged and never sent to the client.
 */
export class AppError extends Error {
  constructor(status, messageKey, { code = codeFromKey(messageKey), values, cause } = {}) {
    super(messageKey, { cause });
    this.name = 'AppError';
    this.status = status;
    this.messageKey = messageKey;
    this.code = code;
    this.values = values;
  }
}

/**
 * Wraps a handler so an unexpected error becomes a 500 with that endpoint's own
 * message ("Could not save the entry.") instead of the generic one.
 */
export const failsWith = (messageKey, handler, { status = 500 } = {}) =>
  async (req, res, next) => {
    try {
      return await handler(req, res, next);
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(status, messageKey, { cause: err });
    }
  };
