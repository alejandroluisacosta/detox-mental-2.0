export const EMPTY_SOURCE_FIELDS = { title: '', author: '', show: '', episode: '' };

export const buildSourcePayload = (sourceTopic, fields) => {
  const names = sourceTopic === 'books' ? ['title', 'author'] : ['show', 'episode'];
  if (!sourceTopic) return undefined;
  const payload = {};
  for (const name of names) payload[name] = fields[name].trim();
  return names.some((name) => payload[name]) ? payload : undefined;
};

const foldText = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const searchableFields = (source) =>
  source.kind === 'book' ? [source.title, source.author] : [source.show];

export const filterSavedSources = (sources, query) => {
  const needle = foldText(query.trim());
  if (!needle) return sources;
  return sources.filter((source) =>
    searchableFields(source).some((field) => field && foldText(field).includes(needle)),
  );
};

export const savedSourceLabel = (source) =>
  source.kind === 'book'
    ? { main: source.title, detail: source.author }
    : { main: source.show, detail: null };

export const fieldsFromSavedSource = (source) =>
  source.kind === 'book' ? { title: source.title, author: source.author ?? '' } : { show: source.show };

const TOPIC_OF_KIND = { book: 'books', podcast: 'podcasts' };
const SUMMARY_FIELDS = { book: ['title', 'author'], podcast: ['show', 'episode'] };

export const sourceTopicOfKind = (kind) => TOPIC_OF_KIND[kind];

export const sourceSummary = (source) =>
  SUMMARY_FIELDS[source.kind]
    .map((field) => source[field])
    .filter(Boolean)
    .join(' · ');
