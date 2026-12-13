export const EMPTY_SOURCE_FIELDS = { title: '', author: '', show: '', episode: '' };

/**
 * The `source` to send with a new entry, or undefined when the title page is
 * blank. Fields are trimmed; the server applies the same rules.
 */
export const buildSourcePayload = (sourceTopic, fields) => {
  const names = sourceTopic === 'books' ? ['title', 'author'] : ['show', 'episode'];
  if (!sourceTopic) return undefined;
  const payload = {};
  for (const name of names) payload[name] = fields[name].trim();
  return names.some((name) => payload[name]) ? payload : undefined;
};
