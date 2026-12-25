import pool from '../db/db.js';
import { AppError, failsWith } from '../errors/AppError.js';
import { getWeekBounds } from '../journalSummaries/summaryWeek.js';
import {
  acceptSuggestion,
  countPendingSuggestionsForWeek,
  createCompassItem,
  deleteCompassItem,
  dismissSuggestion,
  listCompassItems,
  updateCompassItem,
} from './compass.service.js';
import { COMPASS_LIMITS, isCompassKind, parseCompassContent } from './parseCompassItem.js';

const dbFor = (req) => req.db ?? pool;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can never match a row: answer 404 instead of a uuid cast error. */
const idParam = (req) => {
  const raw = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  return UUID_RE.test(raw) ? raw : null;
};

const contentFrom = (raw) => {
  const parsed = parseCompassContent(raw);
  if (!parsed.ok) {
    throw new AppError(400, parsed.messageKey, { values: { max: COMPASS_LIMITS.chars } });
  }
  return parsed.content;
};

const fullError = (kind) =>
  new AppError(409, kind === 'goal' ? 'compassGoalsFull' : 'compassMemoriesFull', {
    code: 'compass_full',
  });

const itemNotFound = () => new AppError(404, 'compassItemNotFound');

const suggestionNotFound = () => new AppError(404, 'compassSuggestionNotFound');

export const getCompass = failsWith('compassLoadFailed', async (req, res) => {
  const db = dbFor(req);
  const { weekStart } = getWeekBounds(new Date());
  const [items, pendingSuggestionCount] = await Promise.all([
    listCompassItems(req.user.id, db),
    countPendingSuggestionsForWeek(req.user.id, weekStart, db),
  ]);
  return res.status(200).json({
    goals: items.filter((item) => item.kind === 'goal'),
    memories: items.filter((item) => item.kind === 'memory'),
    limits: { ...COMPASS_LIMITS },
    pendingSuggestionCount,
  });
});

export const postCompassItem = failsWith('compassSaveFailed', async (req, res) => {
  const kind = req.body?.kind;
  if (!isCompassKind(kind)) {
    throw new AppError(400, 'compassKindInvalid');
  }
  const content = contentFrom(req.body?.content);

  const item = await createCompassItem(
    { userId: req.user.id, kind, content, limit: COMPASS_LIMITS[kind] },
    dbFor(req),
  );
  if (!item) {
    throw fullError(kind);
  }
  return res.status(201).json({ item });
});

export const patchCompassItem = failsWith('compassSaveFailed', async (req, res) => {
  const itemId = idParam(req);
  if (!itemId) throw itemNotFound();

  const content = contentFrom(req.body?.content);

  const item = await updateCompassItem(
    { userId: req.user.id, itemId, content },
    dbFor(req),
  );
  if (!item) throw itemNotFound();
  return res.status(200).json({ item });
});

export const deleteCompassItemForUser = failsWith('compassDeleteFailed', async (req, res) => {
  const itemId = idParam(req);
  if (!itemId) throw itemNotFound();

  const deletedId = await deleteCompassItem({ userId: req.user.id, itemId }, dbFor(req));
  if (!deletedId) throw itemNotFound();
  return res.status(204).send();
});

export const acceptCompassSuggestion = failsWith('compassSuggestionFailed', async (req, res) => {
  const suggestionId = idParam(req);
  if (!suggestionId) throw suggestionNotFound();

  const rawContent = req.body?.content;
  const content =
    rawContent === undefined || rawContent === null ? undefined : contentFrom(rawContent);

  const result = await acceptSuggestion(
    { userId: req.user.id, suggestionId, content, limits: COMPASS_LIMITS },
    dbFor(req),
  );
  if (result.error === 'not_found') throw suggestionNotFound();
  if (result.error === 'content_not_allowed') {
    throw new AppError(400, 'compassSuggestionContentNotAllowed');
  }
  if (result.error === 'stale') {
    throw new AppError(409, 'compassSuggestionStale');
  }
  if (result.error === 'full') {
    throw fullError(result.kind);
  }
  if (result.removedItemId) {
    return res.status(200).json({ removedItemId: result.removedItemId });
  }
  return res.status(200).json({ item: result.item });
});

export const dismissCompassSuggestion = failsWith('compassSuggestionFailed', async (req, res) => {
  const suggestionId = idParam(req);
  if (!suggestionId) throw suggestionNotFound();

  const dismissedId = await dismissSuggestion(
    { userId: req.user.id, suggestionId },
    dbFor(req),
  );
  if (!dismissedId) throw suggestionNotFound();
  return res.status(204).send();
});
