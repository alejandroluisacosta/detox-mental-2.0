import pool from '../db/db.js';
import { allowFirstReflection } from '../rateLimit/limits.js';
import { clientIp } from '../rateLimit/clientIp.js';
import { generateFirstReflectionContent } from '../journalSummaries/journalSummaries.generation.js';
import { AppError } from '../errors/AppError.js';
import { localeFromRequest } from '../i18n/locale.js';

export const FIRST_REFLECTION_MIN_CHARS = 200;
export const FIRST_REFLECTION_MAX_CHARS = 3000;

const contentFrom = (raw) => {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (content.length < FIRST_REFLECTION_MIN_CHARS) {
    throw new AppError(400, 'firstReflectionTooShort', {
      values: { min: FIRST_REFLECTION_MIN_CHARS },
    });
  }
  if (content.length > FIRST_REFLECTION_MAX_CHARS) {
    throw new AppError(400, 'firstReflectionTooLong', {
      values: { max: FIRST_REFLECTION_MAX_CHARS },
    });
  }
  return content;
};

const generationFailure = (err) => {
  // Not the error itself: its message can quote the visitor's text into the logs.
  const cause = { name: err?.name, code: err?.code };
  if (err?.code === 'missing_hf_token') {
    return new AppError(503, 'firstReflectionUnavailable', { cause });
  }
  if (err?.code === 'summary_timeout') {
    return new AppError(504, 'summaryTimeout', { cause });
  }
  return new AppError(502, 'firstReflectionFailed', { cause });
};

/**
 * Anonymous first-entry reflection. Stores nothing: the entry and the
 * reflection only travel in the request and response. The only write is the
 * rate-limit event, keyed by a hashed IP. Never log the request body or a
 * provider error message, since either can carry the visitor's text.
 */
export const postFirstReflection = async (req, res) => {
  const locale = localeFromRequest(req);

  if (process.env.FIRST_REFLECTION_DISABLED === 'true') {
    throw new AppError(503, 'firstReflectionUnavailable');
  }

  const content = contentFrom(req.body?.content);

  const allowed = await allowFirstReflection({ ip: clientIp(req), db: req.db ?? pool });
  if (!allowed) {
    throw new AppError(429, 'firstReflectionLimited', {
      code: 'first_reflection_rate_limited',
    });
  }

  const generate = req.generateFirstReflection ?? generateFirstReflectionContent;
  const abort = new AbortController();
  const onClose = () => abort.abort();
  req.on('close', onClose);

  try {
    const generated = await generate({
      content,
      locale,
      signal: abort.signal,
    });
    return res.status(200).json({
      reflection: {
        summaryText: generated.summaryText,
        mainTopics: generated.mainTopics,
        bestQuote: generated.bestQuote,
        socraticText: generated.socraticText,
        machiavelliText: generated.machiavelliText,
      },
    });
  } catch (err) {
    throw generationFailure(err);
  } finally {
    req.removeListener('close', onClose);
  }
};
