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
 * 'list': empty field with saved ideas; tap opens the ideas sheet.
 */
export const writingIdeaBulbMode = ({ signedIn, text, ideaCount = 0 }) => {
  if (!signedIn) return 'hidden';
  const length = writingIdeaLength(text);
  if (length > WRITING_IDEA_MAX_CHARS) return 'dim';
  if (length > 0) return 'save';
  if (ideaCount > 0) return 'list';
  return 'dim';
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long ago an idea was saved, as a locale key plus count: whole days
 * ("now", "yesterday", "N days ago"), then whole weeks from day 7.
 */
export const writingIdeaAge = (createdAt, now = new Date()) => {
  const days = Math.max(0, Math.floor((now.getTime() - Date.parse(createdAt)) / DAY_MS));
  if (days < 1) return { key: 'writingIdeas.ageNow' };
  if (days === 1) return { key: 'writingIdeas.ageYesterday' };
  if (days < 7) return { key: 'writingIdeas.ageDays', count: days };
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? { key: 'writingIdeas.ageWeek' } : { key: 'writingIdeas.ageWeeks', count: weeks };
};

export const showWritingIdeaCounter = (text) =>
  writingIdeaLength(text) >= WRITING_IDEA_MAX_CHARS - WRITING_IDEA_COUNTER_MARGIN;
