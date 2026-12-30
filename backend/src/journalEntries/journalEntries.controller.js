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
import { AppError, failsWith } from '../errors/AppError.js';
import { parseWritingIdeaId } from '../writingIdeas/parseWritingIdea.js';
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

export const parseTopics = async (raw, userId, db) => {
  if (raw === undefined || raw === null) {
    return [];
  }

  if (!Array.isArray(raw)) {
    throw new AppError(400, 'topicsMustBeList');
  }

  if (raw.length > MAX_TOPICS) {
    throw new AppError(400, 'tooManyTopics', { values: { max: MAX_TOPICS } });
  }

  const custom = await listCustomTopicsForUser(userId, db);
  const allowed = new Set([
    ...ALLOWED_JOURNAL_TOPICS,
    ...custom.map((topic) => topic.name),
  ]);

  const topics = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item)) {
      throw new AppError(400, 'invalidTopic');
    }
    if (topics.includes(item)) {
      throw new AppError(400, 'duplicateTopic');
    }
    topics.push(item);
  }

  if (topics.includes('books') && topics.includes('podcasts')) {
    throw new AppError(400, 'sourceTopicsConflict');
  }

  return topics;
};

const parseSource = (raw, topics) => {
  if (raw === undefined || raw === null) return null;

  const kind = sourceKindOfTopics(topics);
  if (!kind) {
    throw new AppError(400, 'sourceNeedsTopic');
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError(400, 'sourceInvalid');
  }
  const fields = Object.keys(SOURCE_KINDS[kind].columns);
  const foreign = Object.keys(MAX_SOURCE_CHARS).filter((field) => !fields.includes(field));
  if (foreign.some((field) => raw[field] !== undefined && raw[field] !== null)) {
    throw new AppError(400, 'sourceInvalid');
  }

  const values = {};
  for (const field of fields) {
    const max = MAX_SOURCE_CHARS[field];
    const value = raw[field];
    if (value !== undefined && value !== null && typeof value !== 'string') {
      throw new AppError(400, 'sourceInvalid');
    }
    const trimmed = (value ?? '').trim();
    if (trimmed.length > max) {
      throw new AppError(400, 'sourceFieldTooLong', { values: { max } });
    }
    values[field] = trimmed || null;
  }

  if (Object.values(values).every((value) => value === null)) {
    return null;
  }

  return { kind, ...values };
};

export const getJournalEntries = failsWith('entriesLoadFailed', async (req, res) => {
  const rawTopic = req.query?.topic;
  let filter = null;

  if (rawTopic !== undefined) {
    if (typeof rawTopic !== 'string' || rawTopic !== 'meditations') {
      throw new AppError(400, 'invalidTopic');
    }
    filter = { topic: 'meditations' };
  }

  const db = req.db ?? pool;
  const entries = await listJournalEntriesForUser(req.user.id, db, filter);
  return res.status(200).json({ entries });
});

export const parseEntryContent = (raw) => {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (!content) {
    throw new AppError(400, 'emptyContent');
  }
  if (content.length > MAX_ENTRY_CHARS) {
    throw new AppError(400, 'contentTooLong', { values: { max: MAX_ENTRY_CHARS } });
  }
  return content;
};

export const postJournalEntry = failsWith('saveFailed', async (req, res) => {
  const content = parseEntryContent(req.body?.content);

  const db = req.db ?? pool;
  const topics = await parseTopics(req.body?.topics, req.user.id, db);
  const source = parseSource(req.body?.source, topics);
  const entry = await createJournalEntry(req.user.id, content, topics, db, {
    source,
    writingIdeaId: parseWritingIdeaId(req.body?.writingIdeaId),
  });
  return res.status(201).json({ entry });
});

export const deleteJournalEntry = failsWith('deleteFailed', async (req, res) => {
  const entryId = typeof req.params.id === 'string' ? req.params.id.trim() : '';

  if (!entryId) {
    throw new AppError(400, 'invalidEntryId');
  }

  const deletedId = await deleteJournalEntryForUser(req.user.id, entryId, req.db ?? pool);
  if (!deletedId) {
    throw new AppError(404, 'entryNotFound');
  }
  return res.status(204).send();
});

export const patchJournalEntryTopics = failsWith('topicsUpdateFailed', async (req, res) => {
  const entryId = typeof req.params.id === 'string' ? req.params.id.trim() : '';

  if (!entryId) {
    throw new AppError(400, 'invalidEntryId');
  }

  if (!Object.hasOwn(req.body ?? {}, 'topics')) {
    throw new AppError(400, 'topicsMustBeList');
  }

  const db = req.db ?? pool;
  const topics = await parseTopics(req.body.topics, req.user.id, db);
  const { entry, error } = await updateJournalEntryTopicsForUser(req.user.id, entryId, topics, db);
  if (error) {
    throw new AppError(error === 'stepTopicsLocked' ? 409 : 404, error);
  }
  return res.status(200).json({ entry });
});

export const getSavedSources = failsWith('sourcesLoadFailed', async (req, res) => {
  const kind = req.query?.kind;
  if (!Object.keys(SOURCE_KINDS).includes(kind)) {
    throw new AppError(400, 'sourceKindInvalid');
  }

  const sources = await listSavedSourcesForUser(req.user.id, kind, req.db ?? pool);
  return res.status(200).json({ sources });
});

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

export const getJournalMemory = failsWith('memoryLoadFailed', async (req, res) => {
  const resolved = memoryToday(req);
  if (!resolved.ok) {
    throw new AppError(400, 'memoryDateInvalid');
  }

  const { today } = resolved;
  const db = req.db ?? pool;
  for (const { horizon, date } of memoryLookupDates(today)) {
    const { start, end } = utcDayWindow(date);
    const entries = await listJournalEntriesInWindowForUser(req.user.id, start, end, db);
    if (entries.length > 0) {
      return res.status(200).json({ today, memory: { horizon, date, entries } });
    }
  }
  return res.status(200).json({ today, memory: null });
});
