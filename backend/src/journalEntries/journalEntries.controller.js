import {
  createJournalEntry,
  listJournalEntriesForUser,
  listJournalEntriesInWindowForUser,
  deleteJournalEntryForUser,
  updateJournalEntryTopicsForUser,
  listSavedSourcesForUser,
  SOURCE_KINDS,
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
const MAX_SOURCE_CHARS = { title: 120, author: 80, show: 120, episode: 80 };

const sourceKindOfTopics = (topics) =>
  Object.keys(SOURCE_KINDS).find((kind) => topics.includes(SOURCE_KINDS[kind].topic));

const MAX_TOPICS = 3;
// Bounds storage and the text each weekly summary sends to the model.
export const MAX_ENTRY_CHARS = 10000;

export const parseTopics = async (raw, locale, userId, db) => {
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

  const kind = sourceKindOfTopics(topics);
  if (!kind) {
    return { ok: false, message: journalMessage(locale, 'sourceNeedsTopic') };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: journalMessage(locale, 'sourceInvalid') };
  }
  const fields = Object.keys(SOURCE_KINDS[kind].columns);
  const foreign = Object.keys(MAX_SOURCE_CHARS).filter((field) => !fields.includes(field));
  if (foreign.some((field) => raw[field] !== undefined && raw[field] !== null)) {
    return { ok: false, message: journalMessage(locale, 'sourceInvalid') };
  }

  const values = {};
  for (const field of fields) {
    const max = MAX_SOURCE_CHARS[field];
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

  return { ok: true, source: { kind, ...values } };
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

export const parseEntryContent = (raw, locale) => {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (!content) return { ok: false, message: journalMessage(locale, 'emptyContent') };
  if (content.length > MAX_ENTRY_CHARS) {
    return {
      ok: false,
      message: journalMessage(locale, 'contentTooLong', { max: MAX_ENTRY_CHARS }),
    };
  }
  return { ok: true, content };
};

export const postJournalEntry = async (req, res) => {
  const locale = localeFromRequest(req);
  const parsedContent = parseEntryContent(req.body?.content, locale);
  if (!parsedContent.ok) {
    return res.status(400).json({ message: parsedContent.message });
  }
  const { content } = parsedContent;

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

    const result = await updateJournalEntryTopicsForUser(
      req.user.id,
      entryId,
      parsedTopics.topics,
      db,
    );
    if (result.error) {
      const status = result.error === 'stepTopicsLocked' ? 409 : 404;
      return res.status(status).json({ message: journalMessage(locale, result.error) });
    }
    return res.status(200).json({ entry: result.entry });
  } catch (err) {
    console.error('[journal-entries PATCH]', err);
    return res.status(500).json({ message: journalMessage(locale, 'topicsUpdateFailed') });
  }
};

export const getSavedSources = async (req, res) => {
  const locale = localeFromRequest(req);
  const kind = req.query?.kind;
  if (!Object.keys(SOURCE_KINDS).includes(kind)) {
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
