import pool from '../db/db.js';
import {
  countCustomTopicsForUser,
  createCustomTopic,
  deleteCustomTopic,
  listCustomTopicsWithEntryCounts,
  renameCustomTopic,
} from './journalTopics.service.js';
import {
  MAX_CUSTOM_JOURNAL_TOPICS,
  MAX_TOPIC_NAME_LENGTH,
  parseTopicName,
} from './parseTopicName.js';
import { AppError, failsWith } from '../errors/AppError.js';

const nameFrom = (req) => {
  const parsed = parseTopicName(req.body?.name);
  if (!parsed.ok) {
    throw new AppError(400, parsed.messageKey, { values: { max: MAX_TOPIC_NAME_LENGTH } });
  }
  return parsed.name;
};

const UNIQUE_VIOLATION = '23505';

const rejectDuplicateName = (err) => {
  throw err.code === UNIQUE_VIOLATION
    ? new AppError(409, 'topicNameDuplicate', { cause: err })
    : err;
};

const INVALID_TEXT_REPRESENTATION = '22P02';

// The id is not a valid UUID, so no topic can match it.
const rejectInvalidId = (err) => {
  throw err.code === INVALID_TEXT_REPRESENTATION
    ? new AppError(404, 'customTopicNotFound', { cause: err })
    : err;
};

export const getCustomTopics = failsWith('topicsLoadFailed', async (req, res) => {
  const topics = await listCustomTopicsWithEntryCounts(req.user.id, req.db ?? pool);
  return res.status(200).json({ topics });
});

export const postCustomTopic = failsWith('topicCreateFailed', async (req, res) => {
  const name = nameFrom(req);

  const count = await countCustomTopicsForUser(req.user.id);
  if (count >= MAX_CUSTOM_JOURNAL_TOPICS) {
    throw new AppError(400, 'tooManyCustomTopics', { values: { max: MAX_CUSTOM_JOURNAL_TOPICS } });
  }

  const topic = await createCustomTopic(req.user.id, name).catch(rejectDuplicateName);
  return res.status(201).json({ topic });
});

export const patchCustomTopic = failsWith('topicRenameFailed', async (req, res) => {
  const topicId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!topicId) {
    throw new AppError(400, 'customTopicNotFound');
  }

  const name = nameFrom(req);

  const topic = await renameCustomTopic(req.user.id, topicId, name, req.db ?? pool).catch(
    rejectDuplicateName,
  );
  if (!topic) {
    throw new AppError(404, 'customTopicNotFound');
  }
  return res.status(200).json({ topic });
});

export const removeCustomTopic = failsWith('topicDeleteFailed', async (req, res) => {
  const topicId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!topicId) {
    throw new AppError(404, 'customTopicNotFound');
  }

  const deleted = await deleteCustomTopic(req.user.id, topicId, req.db ?? pool).catch(
    rejectInvalidId,
  );
  if (!deleted) {
    throw new AppError(404, 'customTopicNotFound');
  }
  return res.status(204).end();
});
