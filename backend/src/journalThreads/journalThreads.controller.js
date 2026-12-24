import pool from '../db/db.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import { parseEntryContent, parseTopics } from '../journalEntries/journalEntries.controller.js';
import {
  addThreadStepForUser,
  deleteJournalThreadForUser,
  listJournalThreadsForUser,
  startJournalThreadForUser,
  updateJournalThreadForUser,
} from './journalThreads.service.js';

export const MAX_THREAD_NAME_CHARS = 80;

const parseThreadName = (raw, locale) => {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) return { ok: false, message: journalMessage(locale, 'threadNameRequired') };
  if (name.length > MAX_THREAD_NAME_CHARS) {
    return {
      ok: false,
      message: journalMessage(locale, 'threadNameTooLong', { max: MAX_THREAD_NAME_CHARS }),
    };
  }
  return { ok: true, name };
};

const ERROR_STATUS = { entryNotFound: 404, entryInThread: 409, threadNotFound: 404 };

// Postgres rejects a malformed uuid with an error; to the client it is just a missing row.
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const parseThreadId = (req) => {
  const id = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  return UUID_PATTERN.test(id) ? id : null;
};

const sendError = (res, locale, error) =>
  res.status(ERROR_STATUS[error]).json({ message: journalMessage(locale, error) });

export const postJournalThread = async (req, res) => {
  const locale = localeFromRequest(req);
  const rawEntryId = req.body?.entryId;
  const entryId = typeof rawEntryId === 'string' ? rawEntryId.trim() : '';
  if (!entryId) {
    return res.status(400).json({ message: journalMessage(locale, 'invalidEntryId') });
  }

  const parsedName = parseThreadName(req.body?.name, locale);
  if (!parsedName.ok) {
    return res.status(400).json({ message: parsedName.message });
  }
  if (!UUID_PATTERN.test(entryId)) return sendError(res, locale, 'entryNotFound');

  try {
    const result = await startJournalThreadForUser(
      req.user.id,
      entryId,
      parsedName.name,
      req.db ?? pool,
    );
    if (result.error) return sendError(res, locale, result.error);
    return res.status(201).json({ thread: result.thread });
  } catch (err) {
    console.error('[journal-threads POST]', err);
    return res.status(500).json({ message: journalMessage(locale, 'threadStartFailed') });
  }
};

export const getJournalThreads = async (req, res) => {
  const locale = localeFromRequest(req);
  try {
    const search = typeof req.query?.q === 'string' ? req.query.q : '';
    const threads = await listJournalThreadsForUser(req.user.id, search, req.db ?? pool);
    return res.status(200).json({ threads });
  } catch (err) {
    console.error('[journal-threads GET]', err);
    return res.status(500).json({ message: journalMessage(locale, 'threadsLoadFailed') });
  }
};

export const postJournalThreadStep = async (req, res) => {
  const locale = localeFromRequest(req);
  const threadId = parseThreadId(req);

  const parsedContent = parseEntryContent(req.body?.content, locale);
  if (!parsedContent.ok) {
    return res.status(400).json({ message: parsedContent.message });
  }
  if (!threadId) return sendError(res, locale, 'threadNotFound');

  try {
    const result = await addThreadStepForUser(
      req.user.id,
      threadId,
      parsedContent.content,
      req.db ?? pool,
    );
    if (result.error) return sendError(res, locale, result.error);
    return res.status(201).json({ entry: result.entry });
  } catch (err) {
    console.error('[journal-threads steps POST]', err);
    return res.status(500).json({ message: journalMessage(locale, 'saveFailed') });
  }
};

export const patchJournalThread = async (req, res) => {
  const locale = localeFromRequest(req);
  const threadId = parseThreadId(req);
  const body = req.body ?? {};
  const renaming = Object.hasOwn(body, 'name');
  const retagging = Object.hasOwn(body, 'topics');

  if (!renaming && !retagging) {
    return res.status(400).json({ message: journalMessage(locale, 'threadChangesRequired') });
  }
  const parsedName = renaming ? parseThreadName(body.name, locale) : null;
  if (parsedName && !parsedName.ok) {
    return res.status(400).json({ message: parsedName.message });
  }
  if (!threadId) return sendError(res, locale, 'threadNotFound');

  try {
    const db = req.db ?? pool;
    const changes = { name: parsedName?.name };
    if (retagging) {
      const parsedTopics = await parseTopics(body.topics, locale, req.user.id, db);
      if (!parsedTopics.ok) {
        return res.status(400).json({ message: parsedTopics.message });
      }
      changes.topics = parsedTopics.topics;
    }

    const result = await updateJournalThreadForUser(req.user.id, threadId, changes, db);
    if (result.error) return sendError(res, locale, result.error);
    return res.status(200).json({ thread: result.thread });
  } catch (err) {
    console.error('[journal-threads PATCH]', err);
    return res.status(500).json({ message: journalMessage(locale, 'threadUpdateFailed') });
  }
};

export const deleteJournalThread = async (req, res) => {
  const locale = localeFromRequest(req);
  const threadId = parseThreadId(req);
  if (!threadId) return sendError(res, locale, 'threadNotFound');

  try {
    const deleted = await deleteJournalThreadForUser(req.user.id, threadId, req.db ?? pool);
    if (!deleted) return sendError(res, locale, 'threadNotFound');
    return res.status(204).send();
  } catch (err) {
    console.error('[journal-threads DELETE]', err);
    return res.status(500).json({ message: journalMessage(locale, 'threadDeleteFailed') });
  }
};
