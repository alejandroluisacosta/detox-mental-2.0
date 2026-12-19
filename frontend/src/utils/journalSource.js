export const EMPTY_SOURCE_FIELDS = { title: '', author: '', show: '', episode: '' };

export const buildSourcePayload = (sourceTopic, fields) => {
  const names = sourceTopic === 'books' ? ['title', 'author'] : ['show', 'episode'];
  if (!sourceTopic) return undefined;
  const payload = {};
  for (const name of names) payload[name] = fields[name].trim();
  return names.some((name) => payload[name]) ? payload : undefined;
};

const TOPIC_OF_KIND = { book: 'books', podcast: 'podcasts' };
const SUMMARY_FIELDS = { book: ['title', 'author'], podcast: ['show', 'episode'] };

export const sourceTopicOfKind = (kind) => TOPIC_OF_KIND[kind];

export const sourceSummary = (source) =>
  SUMMARY_FIELDS[source.kind]
    .map((field) => source[field])
    .filter(Boolean)
    .join(' · ');
