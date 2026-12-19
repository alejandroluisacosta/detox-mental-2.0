export const EMPTY_SOURCE_FIELDS = { title: '', author: '', show: '', episode: '' };

export const buildSourcePayload = (sourceTopic, fields) => {
  const names = sourceTopic === 'books' ? ['title', 'author'] : ['show', 'episode'];
  if (!sourceTopic) return undefined;
  const payload = {};
  for (const name of names) payload[name] = fields[name].trim();
  return names.some((name) => payload[name]) ? payload : undefined;
};
