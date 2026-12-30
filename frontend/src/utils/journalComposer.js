/**
 * The journal composer's text and the Writing Idea opened in it, changed
 * together so that no save, open or undo, in any order, drops typed text.
 * `idea` is `{ id, content }` as it was when opened, or null.
 */
export const EMPTY_COMPOSER = { text: '', idea: null };

/** Emptying the field releases the opened idea. */
export const typeText = (composer, text) => ({ text, idea: text.trim() ? composer.idea : null });

export const appendText = (composer, added) => ({
  ...composer,
  text: composer.text.trim() ? `${composer.text.trimEnd()}\n\n${added}` : added,
});

export const openIdeaIn = ({ text }, { id, content }) => ({
  text: text.trim() ? `${text.trimEnd()}\n${content}\n` : `${content}\n`,
  idea: { id, content },
});

export const releaseIdea = (composer, ideaId) =>
  composer.idea?.id === ideaId ? { ...composer, idea: null } : composer;

/**
 * Takes out text that is now saved, and releases the idea it was saved from.
 * An undo may have put other text above it meanwhile, which stays. If the saved
 * text was edited since, nothing changes.
 */
export const takeOutSaved = (composer, saved, ideaId = null) => {
  const { text } = composer;
  if (text === saved) return EMPTY_COMPOSER;
  if (!text.endsWith(`\n${saved}`)) return composer;
  return releaseIdea(typeText(composer, text.slice(0, -saved.length - 1)), ideaId);
};

/**
 * Puts undone text back above anything typed since. If its idea was opened
 * meanwhile, the field may already hold the text; then it is not repeated.
 */
export const putBack = (composer, typed, ideaId) => {
  const { text, idea } = composer;
  if (!text.trim()) return { ...composer, text: typed };
  const alreadyThere = idea?.id === ideaId && `\n${text}`.includes(`\n${typed.trim()}`);
  return alreadyThere ? composer : { ...composer, text: `${typed.trimEnd()}\n${text}` };
};
