export const WRITING_IDEA_LIMITS = Object.freeze({
  chars: 280,
  ideas: 20,
  // How long a deleted idea can be restored (undo); after that it is purged.
  undoSeconds: 60,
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
