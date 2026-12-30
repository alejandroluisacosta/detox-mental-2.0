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

const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** An idea's `createdAt` as the API returns it, or null for anything else. */
export const parseWritingIdeaCreatedAt = (raw) => {
  if (typeof raw !== 'string' || !ISO_INSTANT_RE.test(raw)) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};
