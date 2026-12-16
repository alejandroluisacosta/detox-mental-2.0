/**
 * The `#entry-<id>` link format: a reflection's "Read the full entry" points
 * at one entry in the journal history, which reads the id back and scrolls
 * to the card whose element id is `entry-<id>`.
 */
const ENTRY_ID_PREFIX = 'entry-';
const ENTRY_HASH_PREFIX = `#${ENTRY_ID_PREFIX}`;

/** Element id of an entry's card in the journal history. */
export const entryAnchorId = (entryId) => `${ENTRY_ID_PREFIX}${entryId}`;

/** URL hash that names one entry. */
export const entryHash = (entryId) => `${ENTRY_HASH_PREFIX}${encodeURIComponent(entryId)}`;

/** The entry id a URL hash names, or null. */
export const entryIdFromHash = (hash) => {
  if (!hash.startsWith(ENTRY_HASH_PREFIX)) return null;
  try {
    return decodeURIComponent(hash.slice(ENTRY_HASH_PREFIX.length)) || null;
  } catch {
    return null;
  }
};
