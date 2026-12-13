export const MAX_JOURNAL_TOPICS = 3;
export const MAX_CUSTOM_JOURNAL_TOPICS = 10;
export const MAX_TOPIC_NAME_LENGTH = 24;

export const JOURNAL_TOPIC_IDS = [
  'work',
  'interpersonal',
  'reflection',
  'wisdom',
  'worries',
  'meditations',
  'books',
  'podcasts',
  'private',
];

export const RESERVED_TOPIC_NAMES = [
  'work',
  'trabajo',
  'interpersonal',
  'reflection',
  'reflexión',
  'wisdom',
  'sabiduría',
  'worries',
  'preocupaciones',
  'meditations',
  'meditaciones',
  'books',
  'libros',
  'podcasts',
  'private',
  'privado',
];

// Topics that carry a Source. An entry has at most one of them.
export const SOURCE_TOPIC_IDS = ['books', 'podcasts'];

// Field limits; must match the backend journal entries controller.
export const MAX_SOURCE_TITLE_CHARS = 120;
export const MAX_SOURCE_PERSON_CHARS = 80;

/**
 * Selects or deselects `topic`. Picking Books or Podcasts replaces the other
 * one, so the swap never trips the topic limit.
 */
export const toggleJournalTopic = (selected, topic) => {
  if (selected.includes(topic)) return selected.filter((item) => item !== topic);
  const base = SOURCE_TOPIC_IDS.includes(topic)
    ? selected.filter((item) => !SOURCE_TOPIC_IDS.includes(item))
    : selected;
  if (base.length >= MAX_JOURNAL_TOPICS) return selected;
  return [...base, topic];
};

/** True when `topic` can be selected: room is left, or it swaps for another Source topic. */
export const canSelectJournalTopic = (selected, topic) =>
  selected.includes(topic) || toggleJournalTopic(selected, topic) !== selected;

export const sourceTopicOf = (topics) => SOURCE_TOPIC_IDS.find((id) => topics.includes(id)) ?? null;
