import pool from '../db/db.js';
import { AppError, failsWith } from '../errors/AppError.js';
import { parseEntryContent, parseTopics } from '../journalEntries/journalEntries.controller.js';
import { parseWritingIdeaId } from '../writingIdeas/parseWritingIdea.js';
import {
  addThreadStepForUser,
  deleteJournalThreadForUser,
  listJournalThreadsForUser,
  startJournalThreadForUser,
  updateJournalThreadForUser,
} from './journalThreads.service.js';

export const MAX_THREAD_NAME_CHARS = 80;

const parseThreadName = (raw) => {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) {
    throw new AppError(400, 'threadNameRequired');
  }
  if (name.length > MAX_THREAD_NAME_CHARS) {
    throw new AppError(400, 'threadNameTooLong', { values: { max: MAX_THREAD_NAME_CHARS } });
  }
  return name;
};

const ERROR_STATUS = { entryNotFound: 404, entryInThread: 409, threadNotFound: 404 };

const serviceError = (error) => new AppError(ERROR_STATUS[error], error);

// Postgres rejects a malformed uuid with an error; to the client it is just a missing row.
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const parseThreadId = (req) => {
  const id = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  return UUID_PATTERN.test(id) ? id : null;
};

export const postJournalThread = failsWith('threadStartFailed', async (req, res) => {
  const rawEntryId = req.body?.entryId;
  const entryId = typeof rawEntryId === 'string' ? rawEntryId.trim() : '';
  if (!entryId) {
    throw new AppError(400, 'invalidEntryId');
  }
  const name = parseThreadName(req.body?.name);
  if (!UUID_PATTERN.test(entryId)) throw serviceError('entryNotFound');

  const { thread, error } = await startJournalThreadForUser(
    req.user.id,
    entryId,
    name,
    req.db ?? pool,
  );
  if (error) throw serviceError(error);
  return res.status(201).json({ thread });
});

export const getJournalThreads = failsWith('threadsLoadFailed', async (req, res) => {
  const search = typeof req.query?.q === 'string' ? req.query.q : '';
  const threads = await listJournalThreadsForUser(req.user.id, search, req.db ?? pool);
  return res.status(200).json({ threads });
});

export const postJournalThreadStep = failsWith('saveFailed', async (req, res) => {
  const threadId = parseThreadId(req);
  const content = parseEntryContent(req.body?.content);
  if (!threadId) throw serviceError('threadNotFound');

  const { entry, error } = await addThreadStepForUser(
    req.user.id,
    threadId,
    { content, writingIdeaId: parseWritingIdeaId(req.body?.writingIdeaId) },
    req.db ?? pool,
  );
  if (error) throw serviceError(error);
  return res.status(201).json({ entry });
});

export const patchJournalThread = failsWith('threadUpdateFailed', async (req, res) => {
  const threadId = parseThreadId(req);
  const body = req.body ?? {};
  const renaming = Object.hasOwn(body, 'name');
  const retagging = Object.hasOwn(body, 'topics');

  if (!renaming && !retagging) {
    throw new AppError(400, 'threadChangesRequired');
  }
  const name = renaming ? parseThreadName(body.name) : undefined;
  if (!threadId) throw serviceError('threadNotFound');

  const db = req.db ?? pool;
  const topics = retagging ? await parseTopics(body.topics, req.user.id, db) : undefined;
  const { thread, error } = await updateJournalThreadForUser(
    req.user.id,
    threadId,
    { name, topics },
    db,
  );
  if (error) throw serviceError(error);
  return res.status(200).json({ thread });
});

export const deleteJournalThread = failsWith('threadDeleteFailed', async (req, res) => {
  const threadId = parseThreadId(req);
  if (!threadId) throw serviceError('threadNotFound');

  const deleted = await deleteJournalThreadForUser(req.user.id, threadId, req.db ?? pool);
  if (!deleted) throw serviceError('threadNotFound');
  return res.status(204).send();
});
