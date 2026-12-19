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
