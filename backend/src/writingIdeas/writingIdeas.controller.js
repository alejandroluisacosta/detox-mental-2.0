import pool from '../db/db.js';
import { AppError, failsWith } from '../errors/AppError.js';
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
  parseWritingIdeaId,
} from './parseWritingIdea.js';

const dbFor = (req) => req.db ?? pool;

const ideaNotFound = () => new AppError(404, 'writingIdeaNotFound');

const ideasFull = () =>
  new AppError(400, 'writingIdeasFull', { values: { max: WRITING_IDEA_LIMITS.ideas } });

const requireIdeaId = (req) => {
  const ideaId = parseWritingIdeaId(req.params?.id);
  if (!ideaId) throw ideaNotFound();
  return ideaId;
};

export const getWritingIdeas = failsWith('writingIdeasLoadFailed', async (req, res) => {
  const ideas = await listWritingIdeas(req.user.id, dbFor(req));
  return res.status(200).json({ ideas });
});

export const postWritingIdea = failsWith('writingIdeaSaveFailed', async (req, res) => {
  const content = parseWritingIdeaContent(req.body?.content);
  const idea = await createWritingIdea(
    { userId: req.user.id, content, limit: WRITING_IDEA_LIMITS.ideas },
    dbFor(req),
  );
  if (!idea) throw ideasFull();
  return res.status(201).json({ idea });
});

export const deleteWritingIdea = failsWith('writingIdeaDeleteFailed', async (req, res) => {
  const ideaId = requireIdeaId(req);
  const idea = await deleteWritingIdeaForUser({ userId: req.user.id, ideaId }, dbFor(req));
  if (!idea) throw ideaNotFound();
  return res.status(200).json({ idea });
});

export const patchWritingIdea = failsWith('writingIdeaUpdateFailed', async (req, res) => {
  const ideaId = requireIdeaId(req);
  const content = parseWritingIdeaContent(req.body?.content);
  const idea = await updateWritingIdeaForUser(
    { userId: req.user.id, ideaId, content },
    dbFor(req),
  );
  if (!idea) throw ideaNotFound();
  return res.status(200).json({ idea });
});

/**
 * Undo of a delete. The server keeps nothing of a deleted idea, so the client
 * sends back what the delete answered with, checked like any other input.
 */
export const restoreWritingIdea = failsWith('writingIdeaRestoreFailed', async (req, res) => {
  const ideaId = requireIdeaId(req);
  const content = parseWritingIdeaContent(req.body?.content);
  const createdAt = parseWritingIdeaCreatedAt(req.body?.createdAt);
  if (!createdAt) throw new AppError(400, 'writingIdeaRestoreFailed');

  const result = await restoreWritingIdeaForUser(
    { userId: req.user.id, ideaId, content, createdAt, limit: WRITING_IDEA_LIMITS.ideas },
    dbFor(req),
  );
  if (result.status === 'id_taken') throw ideaNotFound();
  if (result.status === 'cap_reached') throw ideasFull();
  return res.status(200).json({ idea: result.idea });
});
