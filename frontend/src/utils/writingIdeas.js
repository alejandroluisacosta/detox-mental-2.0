// Must match WRITING_IDEA_LIMITS.chars in the backend.
export const WRITING_IDEA_MAX_CHARS = 280;
// The "N / 280" counter shows once the text is this close to the limit.
export const WRITING_IDEA_COUNTER_MARGIN = 40;
export const WRITING_IDEA_TOAST_MS = 5000;

/** Characters as the backend counts them (code points, so an emoji is one). */
export const writingIdeaLength = (text) => Array.from(text.trim()).length;

/**
 * What the light bulb next to COMPLETAR does for the current composer state.
 * 'hidden': not rendered. 'dim': faded and inert. 'save': tap saves the text.
 * The 'list' state (empty field with saved ideas opens the sheet) comes with #195.
 */
export const writingIdeaBulbMode = ({ signedIn, text }) => {
  if (!signedIn) return 'hidden';
  const length = writingIdeaLength(text);
  if (length > WRITING_IDEA_MAX_CHARS) return 'dim';
  if (length > 0) return 'save';
  return 'dim';
};

export const showWritingIdeaCounter = (text) =>
  writingIdeaLength(text) > WRITING_IDEA_MAX_CHARS - WRITING_IDEA_COUNTER_MARGIN;
