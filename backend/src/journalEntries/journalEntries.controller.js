import {
  createJournalEntry,
  listJournalEntriesForUser,
  listJournalEntriesInWindowForUser,
  deleteJournalEntryForUser,
  updateJournalEntryTopicsForUser,
  listSavedSourcesForUser,
} from './journalEntries.service.js';
import pool from '../db/db.js';
import { listCustomTopicsForUser } from '../journalTopics/journalTopics.service.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import {
  memoryLookupDates,
  parseIsoDate,
  utcDateOf,
  utcDayWindow,
} from './journalMemoryDates.js';

export const ALLOWED_JOURNAL_TOPICS = [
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

// Must match the composer inputs' maxLength.
const MAX_SOURCE_TITLE_CHARS = 120;
const MAX_SOURCE_PERSON_CHARS = 80;

const SOURCE_KINDS = {
  books: {
    kind: 'book',
    fields: { title: { max: MAX_SOURCE_TITLE_CHARS }, author: { max: MAX_SOURCE_PERSON_CHARS } },
    foreign: ['show', 'episode'],
  },
  podcasts: {
    kind: 'podcast',
    fields: { show: { max: MAX_SOURCE_TITLE_CHARS }, episode: { max: MAX_SOURCE_PERSON_CHARS } },
    foreign: ['title', 'author'],
  },
};

const SAVED_SOURCE_KINDS = Object.values(SOURCE_KINDS).map(({ kind }) => kind);

const MAX_TOPICS = 3;
// Bounds storage and the text each weekly summary sends to the model.
export const MAX_ENTRY_CHARS = 10000;

const parseTopics = async (raw, locale, userId, db) => {
  if (raw === undefined || raw === null) {
    return { ok: true, topics: [] };
  }

  if (!Array.isArray(raw)) {
    return { ok: false, message: journalMessage(locale, 'topicsMustBeList') };
  }

  if (raw.length > MAX_TOPICS) {
    return {
      ok: false,
      message: journalMessage(locale, 'tooManyTopics', { max: MAX_TOPICS }),
    };
  }

  const custom = await listCustomTopicsForUser(userId, db);
  const allowed = new Set([
    ...ALLOWED_JOURNAL_TOPICS,
    ...custom.map((topic) => topic.name),
  ]);

  const topics = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item)) {
      return { ok: false, message: journalMessage(locale, 'invalidTopic') };
    }
    if (topics.includes(item)) {
      return { ok: false, message: journalMessage(locale, 'duplicateTopic') };
    }
    topics.push(item);
  }

  if (topics.includes('books') && topics.includes('podcasts')) {
    return { ok: false, message: journalMessage(locale, 'sourceTopicsConflict') };
  }

  return { ok: true, topics };
};

const parseSource = (raw, topics, locale) => {
  if (raw === undefined || raw === null) return { ok: true, source: null };

  const config = SOURCE_KINDS[topics.find((topic) => SOURCE_KINDS[topic])];
  if (!config) {
    return { ok: false, message: journalMessage(locale, 'sourceNeedsTopic') };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: journalMessage(locale, 'sourceInvalid') };
  }
  if (config.foreign.some((field) => raw[field] !== undefined && raw[field] !== null)) {
    return { ok: false, message: journalMessage(locale, 'sourceInvalid') };
  }

  const values = {};
  for (const [field, { max }] of Object.entries(config.fields)) {
    const value = raw[field];
    if (value !== undefined && value !== null && typeof value !== 'string') {
      return { ok: false, message: journalMessage(locale, 'sourceInvalid') };
    }
    const trimmed = (value ?? '').trim();
    if (trimmed.length > max) {
      return { ok: false, message: journalMessage(locale, 'sourceFieldTooLong', { max }) };
    }
    values[field] = trimmed || null;
  }

  if (Object.values(values).every((value) => value === null)) {
    return { ok: true, source: null };
  }

  return { ok: true, source: { kind: config.kind, ...values } };
};

export const getJournalEntries = async (req, res) => {
  const locale = localeFromRequest(req);
  const rawTopic = req.query?.topic;
  let filter = null;

  if (rawTopic !== undefined) {
    if (typeof rawTopic !== 'string' || rawTopic !== 'meditations') {
      return res.status(400).json({ message: journalMessage(locale, 'invalidTopic') });
    }
    filter = { topic: 'meditations' };
  }

  try {
    const db = req.db ?? pool;
    const entries = await listJournalEntriesForUser(req.user.id, db, filter);
    return res.status(200).json({ entries });
  } catch (err) {
    console.error('[journal-entries GET]', err);
    return res.status(500).json({ message: journalMessage(locale, 'entriesLoadFailed') });
  }
};

export const postJournalEntry = async (req, res) => {
  const locale = localeFromRequest(req);
  const raw = req.body?.content;
  const content = typeof raw === 'string' ? raw.trim() : '';

  if (!content) {
    return res.status(400).json({ message: journalMessage(locale, 'emptyContent') });
  }

  if (content.length > MAX_ENTRY_CHARS) {
    return res.status(400).json({
      message: journalMessage(locale, 'contentTooLong', { max: MAX_ENTRY_CHARS }),
    });
  }

  try {
    const db = req.db ?? pool;
    const parsedTopics = await parseTopics(req.body?.topics, locale, req.user.id, db);
    if (!parsedTopics.ok) {
      return res.status(400).json({ message: parsedTopics.message });
    }

    const parsedSource = parseSource(req.body?.source, parsedTopics.topics, locale);
    if (!parsedSource.ok) {
      return res.status(400).json({ message: parsedSource.message });
    }

    const entry = await createJournalEntry(
      req.user.id,
      content,
      parsedTopics.topics,
      db,
      parsedSource.source,
    );
    return res.status(201).json({ entry });
  } catch (err) {
    console.error('[journal-entries POST]', err);
    return res.status(500).json({ message: journalMessage(locale, 'saveFailed') });
  }
};

export const deleteJournalEntry = async (req, res) => {
  const locale = localeFromRequest(req);
  const entryId = typeof req.params.id === 'string' ? req.params.id.trim() : '';

  if (!entryId) {
    return res.status(400).json({ message: journalMessage(locale, 'invalidEntryId') });
  }

  try {
    const deletedId = await deleteJournalEntryForUser(req.user.id, entryId, req.db ?? pool);
    if (!deletedId) {
      return res.status(404).json({ message: journalMessage(locale, 'entryNotFound') });
    }
    return res.status(204).send();
  } catch (err) {
    console.error('[journal-entries DELETE]', err);
    return res.status(500).json({ message: journalMessage(locale, 'deleteFailed') });
  }
};

export const patchJournalEntryTopics = async (req, res) => {
  const locale = localeFromRequest(req);
  const entryId = typeof req.params.id === 'string' ? req.params.id.trim() : '';

  if (!entryId) {
    return res.status(400).json({ message: journalMessage(locale, 'invalidEntryId') });
  }

  if (!Object.hasOwn(req.body ?? {}, 'topics')) {
    return res.status(400).json({ message: journalMessage(locale, 'topicsMustBeList') });
  }

  try {
    const db = req.db ?? pool;
    const parsedTopics = await parseTopics(req.body.topics, locale, req.user.id, db);
    if (!parsedTopics.ok) {
      return res.status(400).json({ message: parsedTopics.message });
    }

    const entry = await updateJournalEntryTopicsForUser(
      req.user.id,
      entryId,
      parsedTopics.topics,
      db,
    );
    if (!entry) {
      return res.status(404).json({ message: journalMessage(locale, 'entryNotFound') });
    }
    return res.status(200).json({ entry });
  } catch (err) {
    console.error('[journal-entries PATCH]', err);
    return res.status(500).json({ message: journalMessage(locale, 'topicsUpdateFailed') });
  }
};

export const getSavedSources = async (req, res) => {
  const locale = localeFromRequest(req);
  const kind = req.query?.kind;
  if (!SAVED_SOURCE_KINDS.includes(kind)) {
    return res.status(400).json({ message: journalMessage(locale, 'sourceKindInvalid') });
  }

  try {
    const sources = await listSavedSourcesForUser(req.user.id, kind, req.db ?? pool);
    return res.status(200).json({ sources });
  } catch (err) {
    console.error('[journal-sources GET]', err);
    return res.status(500).json({ message: journalMessage(locale, 'sourcesLoadFailed') });
  }
};

/**
 * Picks "today" as a UTC date. Outside production `?date=YYYY-MM-DD` overrides
 * it so anniversaries can be tested without waiting for one.
 */
const memoryToday = (req) => {
  const now = req.now ?? new Date();
  const raw = req.query?.date;
  if (process.env.NODE_ENV === 'production' || raw === undefined) {
    return { ok: true, today: utcDateOf(now) };
  }
  const today = parseIsoDate(raw);
  return today ? { ok: true, today } : { ok: false };
};

export const getJournalMemory = async (req, res) => {
  const locale = localeFromRequest(req);
  const resolved = memoryToday(req);
  if (!resolved.ok) {
    return res.status(400).json({ message: journalMessage(locale, 'memoryDateInvalid') });
  }

  const { today } = resolved;
  const db = req.db ?? pool;
  try {
    for (const { horizon, date } of memoryLookupDates(today)) {
      const { start, end } = utcDayWindow(date);
      const entries = await listJournalEntriesInWindowForUser(req.user.id, start, end, db);
      if (entries.length > 0) {
        return res.status(200).json({ today, memory: { horizon, date, entries } });
      }
    }
    return res.status(200).json({ today, memory: null });
  } catch (err) {
    console.error('[journal-memory GET]', err);
    return res.status(500).json({ message: journalMessage(locale, 'memoryLoadFailed') });
  }
};
