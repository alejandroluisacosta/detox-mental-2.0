// The dropdown offers a show without its episode: the episode belongs to one entry.
export const SOURCE_KINDS = {
  book: { kind: 'book', topic: 'books', primary: 'title', secondary: 'author', savedFields: ['title', 'author'] },
  podcast: { kind: 'podcast', topic: 'podcasts', primary: 'show', secondary: 'episode', savedFields: ['show'] },
};

const fieldsOf = ({ primary, secondary }) => [primary, secondary];

export const sourceKindOfTopic = (topic) =>
  Object.values(SOURCE_KINDS).find((config) => config.topic === topic)?.kind ?? null;

export const sourceTopicOfKind = (kind) => SOURCE_KINDS[kind].topic;

export const EMPTY_SOURCE_FIELDS = Object.fromEntries(
  Object.values(SOURCE_KINDS).flatMap(fieldsOf).map((field) => [field, '']),
);

export const buildSourcePayload = (sourceTopic, fields) => {
  const kind = sourceKindOfTopic(sourceTopic);
  if (!kind) return undefined;
  const names = fieldsOf(SOURCE_KINDS[kind]);
  const payload = {};
  for (const name of names) payload[name] = fields[name].trim();
  return names.some((name) => payload[name]) ? payload : undefined;
};

const foldText = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const searchableFields = (source) =>
  SOURCE_KINDS[source.kind].savedFields.map((field) => source[field]);

export const filterSavedSources = (sources, query) => {
  const needle = foldText(query.trim());
  if (!needle) return sources;
  return sources.filter((source) =>
    searchableFields(source).some((field) => field && foldText(field).includes(needle)),
  );
};

export const savedSourceLabel = (source) => {
  const { primary, secondary, savedFields } = SOURCE_KINDS[source.kind];
  return {
    main: source[primary],
    detail: savedFields.includes(secondary) ? source[secondary] : null,
  };
};

export const fieldsFromSavedSource = (source) =>
  Object.fromEntries(SOURCE_KINDS[source.kind].savedFields.map((field) => [field, source[field] ?? '']));

export const sourceSummary = (source) =>
  fieldsOf(SOURCE_KINDS[source.kind])
    .map((field) => source[field])
    .filter(Boolean)
    .join(' · ');
