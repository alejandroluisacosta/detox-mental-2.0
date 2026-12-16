import express from 'express';
import { login, verify, logout, me } from './auth.controller.js';
import {
  getSessionUnblocks,
  postSessionUnblock,
} from '../sessionUnblocks/sessionUnblocks.controller.js';
import {
  getJournalEntries,
  getJournalMemory,
  postJournalEntry,
  deleteJournalEntry,
  patchJournalEntryTopics,
} from '../journalEntries/journalEntries.controller.js';
import {
  getMeditationFrontMatter,
  patchMeditationFrontMatter,
} from '../journalFrontMatter/journalFrontMatter.controller.js';
import {
  getCustomTopics,
  postCustomTopic,
  patchCustomTopic,
} from '../journalTopics/journalTopics.controller.js';
import {
  uploadJournalImage,
  postJournalTranscription,
} from '../journalTranscription/journalTranscription.controller.js';
import {
  getCurrentJournalSummary,
  postCurrentJournalSummary,
  postCurrentJournalSummaryRevision,
} from '../journalSummaries/journalSummaries.controller.js';
import {
  acceptCompassSuggestion,
  deleteCompassItemForUser,
  dismissCompassSuggestion,
  getCompass,
  patchCompassItem,
  postCompassItem,
} from '../compass/compass.controller.js';
import {
  getCurrentMonthlyReflection,
  getCurrentMonthlyReflectionFacts,
  postCurrentMonthlyReflection,
  getMonthlyReflectionAcknowledgement,
  postMonthlyReflectionAcknowledgement,
} from '../monthlyReflections/monthlyReflections.controller.js';
import { requireAuth } from './auth.middleware.js';

const router = express.Router();

router.post('/login', login);
router.get('/verify', verify);
router.post('/logout', logout);
router.get('/me/unblocked-sessions', requireAuth, getSessionUnblocks);
router.post('/me/unblocked-sessions', requireAuth, postSessionUnblock);
router.get('/me/journal-entries', requireAuth, getJournalEntries);
router.post('/me/journal-entries', requireAuth, postJournalEntry);
router.delete('/me/journal-entries/:id', requireAuth, deleteJournalEntry);
router.patch('/me/journal-entries/:id', requireAuth, patchJournalEntryTopics);
router.get('/me/journal-memory', requireAuth, getJournalMemory);
router.get(
  '/me/journal-meditation-front-matter',
  requireAuth,
  getMeditationFrontMatter,
);
router.patch(
  '/me/journal-meditation-front-matter',
  requireAuth,
  patchMeditationFrontMatter,
);
router.get('/me/journal-topics', requireAuth, getCustomTopics);
router.post('/me/journal-topics', requireAuth, postCustomTopic);
router.patch('/me/journal-topics/:id', requireAuth, patchCustomTopic);
router.post(
  '/me/journal-entries/transcribe',
  requireAuth,
  uploadJournalImage,
  postJournalTranscription,
);
router.get(
  '/me/journal-summaries/current',
  requireAuth,
  getCurrentJournalSummary,
);
router.post(
  '/me/journal-summaries/current',
  requireAuth,
  postCurrentJournalSummary,
);
router.post(
  '/me/journal-summaries/current/revise',
  requireAuth,
  postCurrentJournalSummaryRevision,
);
router.get(
  '/me/monthly-reflections/current',
  requireAuth,
  getCurrentMonthlyReflection,
);
router.post(
  '/me/monthly-reflections/current',
  requireAuth,
  postCurrentMonthlyReflection,
);
router.get(
  '/me/monthly-reflections/current/facts',
  requireAuth,
  getCurrentMonthlyReflectionFacts,
);
router.get(
  '/me/monthly-reflections/acknowledgement',
  requireAuth,
  getMonthlyReflectionAcknowledgement,
);
router.post(
  '/me/monthly-reflections/acknowledgement',
  requireAuth,
  postMonthlyReflectionAcknowledgement,
);
router.get('/me/compass', requireAuth, getCompass);
router.post('/me/compass/items', requireAuth, postCompassItem);
router.patch('/me/compass/items/:id', requireAuth, patchCompassItem);
router.delete('/me/compass/items/:id', requireAuth, deleteCompassItemForUser);
router.post(
  '/me/compass/suggestions/:id/accept',
  requireAuth,
  acceptCompassSuggestion,
);
router.post(
  '/me/compass/suggestions/:id/dismiss',
  requireAuth,
  dismissCompassSuggestion,
);
router.get('/me', requireAuth, me);

export default router;
