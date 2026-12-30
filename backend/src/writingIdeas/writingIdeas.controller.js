import pool from '../db/db.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import {
  createWritingIdea,
  deleteWritingIdeaForUser,
  listWritingIdeas,
  restoreWritingIdeaForUser,
  updateWritingIdeaForUser,
} from './writingIdeas.service.js';
import {
  WRITING_IDEA_LIMITS,
  parseWritingIdeaContent,
  parseWritingIdeaCreatedAt,
} from './parseWritingIdea.js';

const dbFor = (req) => req.db ?? pool;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can never match a row: answer 404 instead of a uuid cast error. */
const idParam = (req) => {
  const raw = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  return UUID_RE.test(raw) ? raw : null;
};

const ideaNotFound = (res, locale) =>
  res.status(404).json({ message: journalMessage(locale, 'writingIdeaNotFound') });

const invalidContent = (res, locale, parsed) =>
  res.status(400).json({
    message: journalMessage(locale, parsed.messageKey, { max: WRITING_IDEA_LIMITS.chars }),
  });

const ideasFull = (res, locale) =>
  res.status(400).json({
    code: 'writing_ideas_full',
    message: journalMessage(locale, 'writingIdeasFull', { max: WRITING_IDEA_LIMITS.ideas }),
  });

export const getWritingIdeas = async (req, res) => {
  const locale = localeFromRequest(req);
  try {
    const ideas = await listWritingIdeas(req.user.id, dbFor(req));
    return res.status(200).json({ ideas });
  } catch (err) {
    console.error('[writing-ideas GET]', err);
    return res.status(500).json({ message: journalMessage(locale, 'writingIdeasLoadFailed') });
  }
};

export const postWritingIdea = async (req, res) => {
  const locale = localeFromRequest(req);
  const parsed = parseWritingIdeaContent(req.body?.content);
  if (!parsed.ok) return invalidContent(res, locale, parsed);

  try {
    const idea = await createWritingIdea(
      { userId: req.user.id, content: parsed.content, limit: WRITING_IDEA_LIMITS.ideas },
      dbFor(req),
    );
    if (!idea) return ideasFull(res, locale);
    return res.status(201).json({ idea });
  } catch (err) {
    console.error('[writing-ideas POST]', err);
    return res.status(500).json({ message: journalMessage(locale, 'writingIdeaSaveFailed') });
  }
};

export const deleteWritingIdea = async (req, res) => {
  const locale = localeFromRequest(req);
  const ideaId = idParam(req);
  if (!ideaId) return ideaNotFound(res, locale);

  try {
    const idea = await deleteWritingIdeaForUser({ userId: req.user.id, ideaId }, dbFor(req));
    if (!idea) return ideaNotFound(res, locale);
    return res.status(200).json({ idea });
  } catch (err) {
    console.error('[writing-ideas DELETE]', err);
    return res.status(500).json({ message: journalMessage(locale, 'writingIdeaDeleteFailed') });
  }
};

export const patchWritingIdea = async (req, res) => {
  const locale = localeFromRequest(req);
  const ideaId = idParam(req);
  if (!ideaId) return ideaNotFound(res, locale);

  const parsed = parseWritingIdeaContent(req.body?.content);
  if (!parsed.ok) return invalidContent(res, locale, parsed);

  try {
    const idea = await updateWritingIdeaForUser(
      { userId: req.user.id, ideaId, content: parsed.content },
      dbFor(req),
    );
    if (!idea) return ideaNotFound(res, locale);
    return res.status(200).json({ idea });
  } catch (err) {
    console.error('[writing-ideas PATCH]', err);
    return res.status(500).json({ message: journalMessage(locale, 'writingIdeaUpdateFailed') });
  }
};

/**
 * Undo of a delete. The server keeps nothing of a deleted idea, so the client
 * sends back what the delete answered with, checked like any other input.
 */
export const restoreWritingIdea = async (req, res) => {
  const locale = localeFromRequest(req);
  const ideaId = idParam(req);
  if (!ideaId) return ideaNotFound(res, locale);

  const parsed = parseWritingIdeaContent(req.body?.content);
  if (!parsed.ok) return invalidContent(res, locale, parsed);

  const createdAt = parseWritingIdeaCreatedAt(req.body?.createdAt);
  if (!createdAt) {
    return res.status(400).json({ message: journalMessage(locale, 'writingIdeaRestoreFailed') });
  }

  try {
    const result = await restoreWritingIdeaForUser(
      {
        userId: req.user.id,
        ideaId,
        content: parsed.content,
        createdAt,
        limit: WRITING_IDEA_LIMITS.ideas,
      },
      dbFor(req),
    );
    if (result.status === 'id_taken') return ideaNotFound(res, locale);
    if (result.status === 'cap_reached') return ideasFull(res, locale);
    return res.status(200).json({ idea: result.idea });
  } catch (err) {
    console.error('[writing-ideas RESTORE]', err);
    return res.status(500).json({ message: journalMessage(locale, 'writingIdeaRestoreFailed') });
  }
};
