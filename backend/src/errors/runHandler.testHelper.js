import { errorHandler } from './errorHandler.js';

/** Runs a handler the way Express 5 does: a rejection goes to the error middleware. */
export const runHandler = async (handler, req, res, next = () => {}) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    errorHandler(err, req, res, next);
  }
};
