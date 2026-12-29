import { verifyJwt, COOKIE_NAME } from './jwt.js';
import { findUserById } from './auth.service.js';
import { AppError } from '../errors/AppError.js';

export function createRequireAuth({ findUserById: lookup = findUserById } = {}) {
  return async function requireAuth(req, res, next) {
    const token = req.cookies?.[COOKIE_NAME];

    if (!token) {
      throw new AppError(401, 'unauthorized');
    }

    let payload;
    try {
      payload = verifyJwt(token); // throws if expired or invalid
    } catch {
      throw new AppError(401, 'unauthorized');
    }

    const user = await lookup(payload.user_id);

    if (!user) {
      // Covers both "user not found" and soft-deleted users (deleted_at IS NOT NULL)
      throw new AppError(401, 'unauthorized');
    }

    req.user = user;
    return next();
  };
}

export const requireAuth = createRequireAuth();
