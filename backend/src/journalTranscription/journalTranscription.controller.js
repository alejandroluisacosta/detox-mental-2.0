import multer from 'multer';
import { validateTranscriptionInput, MAX_IMAGE_BYTES } from './validateTranscriptionInput.js';
import pool from '../db/db.js';
import { allowTranscription } from '../rateLimit/limits.js';
import { transcribeJournalImage } from './journalTranscription.service.js';
import { AppError, failsWith } from '../errors/AppError.js';
import { withoutMessage } from '../errors/logError.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

/**
 * Parses a single in-memory `image` file and turns multer errors
 * (e.g. oversized upload), which carry no status, into 400s.
 */
export const uploadJournalImage = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const messageKey = err.code === 'LIMIT_FILE_SIZE' ? 'imageTooLarge' : 'imageProcessFailed';
    return next(new AppError(400, messageKey, { cause: err }));
  });
};

export const postJournalTranscription = failsWith('transcribeFailed', async (req, res) => {
  const validation = validateTranscriptionInput(req.file);
  if (!validation.valid) {
    throw new AppError(400, validation.messageKey);
  }

  const allowed = await allowTranscription({
    req,
    userId: req.user.id,
    db: req.db ?? pool,
  });
  if (!allowed) {
    throw new AppError(429, 'transcribeRateLimited');
  }

  const transcribe = req.transcribeJournalImage ?? transcribeJournalImage;

  let text;
  try {
    text = await transcribe({ buffer: req.file.buffer, mimeType: validation.mimeType });
  } catch (err) {
    throw new AppError(502, 'transcribeFailed', { cause: withoutMessage(err) });
  }

  if (!text) {
    throw new AppError(422, 'imageUnreadable');
  }

  return res.status(200).json({ text });
});
