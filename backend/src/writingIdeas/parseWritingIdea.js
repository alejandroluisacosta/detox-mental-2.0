import { AppError } from '../errors/AppError.js';

export const WRITING_IDEA_LIMITS = Object.freeze({
  chars: 280,
  ideas: 20,
});

/** Characters as Postgres LENGTH() counts them (code points, not UTF-16 units). */
const charCount = (value) => Array.from(value).length;

export const parseWritingIdeaContent = (raw) => {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (!content) throw new AppError(400, 'writingIdeaContentRequired');
  if (charCount(content) > WRITING_IDEA_LIMITS.chars) {
    throw new AppError(400, 'writingIdeaContentTooLong', {
      values: { max: WRITING_IDEA_LIMITS.chars },
    });
  }
  return content;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can match no idea, so it is null instead of a uuid cast error. */
export const parseWritingIdeaId = (raw) => {
  const id = typeof raw === 'string' ? raw.trim() : '';
  return UUID_RE.test(id) ? id : null;
};

const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** An idea's `createdAt` as the API returns it, or null for anything else. */
export const parseWritingIdeaCreatedAt = (raw) => {
  if (typeof raw !== 'string' || !ISO_INSTANT_RE.test(raw)) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};
