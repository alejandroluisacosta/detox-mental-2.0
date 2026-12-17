export const WRITING_IDEA_LIMITS = Object.freeze({
  chars: 280,
  ideas: 20,
});

/** Characters as Postgres LENGTH() counts them (code points, not UTF-16 units). */
const charCount = (value) => Array.from(value).length;

/**
 * Validate the text of a Writing Idea.
 * @returns {{ ok: true, content: string } | { ok: false, messageKey: string }}
 */
export const parseWritingIdeaContent = (raw) => {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (!content) return { ok: false, messageKey: 'writingIdeaContentRequired' };
  if (charCount(content) > WRITING_IDEA_LIMITS.chars) {
    return { ok: false, messageKey: 'writingIdeaContentTooLong' };
  }
  return { ok: true, content };
};

// Client and server clocks drift; a creation time a little ahead of ours is still real.
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const parsePastTimestamp = (raw, now) => {
  if (typeof raw !== 'string') return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms) || ms > now.getTime() + CLOCK_SKEW_MS) return null;
  return new Date(ms);
};

/**
 * Validate the body of a restore: the deleted idea as the client last saw it.
 * `updatedAt` is optional and falls back to `createdAt`.
 * @returns {{ ok: true, content: string, createdAt: Date, updatedAt: Date }
 *   | { ok: false, messageKey: string }}
 */
export const parseRestoredWritingIdea = (body, now = new Date()) => {
  const parsed = parseWritingIdeaContent(body?.content);
  if (!parsed.ok) return parsed;
  const createdAt = parsePastTimestamp(body?.createdAt, now);
  if (!createdAt) return { ok: false, messageKey: 'writingIdeaRestoreInvalid' };
  const updatedAt = parsePastTimestamp(body?.updatedAt, now) ?? createdAt;
  return { ok: true, content: parsed.content, createdAt, updatedAt };
};
