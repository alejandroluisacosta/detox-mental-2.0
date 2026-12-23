import crypto from 'crypto';
import pool from '../db/db.js';
import { hashToken } from '../auth/token.js';
import { AppError, failsWith } from '../errors/AppError.js';
import {
  isValidSessionId,
  listSessionUnblockIdsForUser,
  recordSessionUnblock,
  findUnlockCodeHash,
} from './sessionUnblocks.service.js';

const dbFor = (req) => req.db ?? pool;

/**
 * Constant-time comparison of two hex-encoded HMAC hashes. Returns false
 * (rather than throwing) when the lengths differ, so a malformed or
 * missing stored hash never crashes the request.
 */
const hashesMatch = (a, b) => {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

export const getSessionUnblocks = failsWith('sessionUnblocksLoadFailed', async (req, res) => {
  const sessionIds = await listSessionUnblockIdsForUser(req.user.id);
  return res.status(200).json({ sessionIds });
});

export const postSessionUnblock = failsWith('sessionUnblockSaveFailed', async (req, res) => {
  const raw = req.body?.sessionId;
  const sessionId = typeof raw === 'string' ? parseInt(raw, 10) : raw;
  const code = req.body?.code;

  if (!isValidSessionId(sessionId)) {
    throw new AppError(400, 'sessionIdInvalid');
  }

  if (typeof code !== 'string' || !code) {
    throw new AppError(403, 'unlockCodeInvalid');
  }

  const db = dbFor(req);
  const storedHash = await findUnlockCodeHash(sessionId, db);

  if (!storedHash || !hashesMatch(hashToken(code), storedHash)) {
    throw new AppError(403, 'unlockCodeInvalid');
  }

  await recordSessionUnblock(req.user.id, sessionId, db);
  return res.status(201).json({ ok: true, sessionId });
});
