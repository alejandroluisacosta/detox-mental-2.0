import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.MAGIC_LINK_SECRET = 'test-secret';

const { default: pool } = await import('../db/db.js');
const { runHandler } = await import('./runHandler.testHelper.js');
const entries = await import('../journalEntries/journalEntries.controller.js');
const topics = await import('../journalTopics/journalTopics.controller.js');
const threads = await import('../journalThreads/journalThreads.controller.js');
const ideas = await import('../writingIdeas/writingIdeas.controller.js');
const summaries = await import('../journalSummaries/journalSummaries.controller.js');
const compass = await import('../compass/compass.controller.js');
const frontMatter = await import('../journalFrontMatter/journalFrontMatter.controller.js');
const unblocks = await import('../sessionUnblocks/sessionUnblocks.controller.js');
const { getPublicStats } = await import('../publicStats/publicStats.controller.js');
const { postJournalTranscription } = await import(
  '../journalTranscription/journalTranscription.controller.js'
);
const { failingLlm } = await import('../llm/llm.testHelper.js');
const { memoryRateLimitDb } = await import('../rateLimit/rateLimit.testDb.js');

const ID = 'a0000000-0000-4000-8000-00000000000a';

const dbDown = async () => {
  throw new Error('connect ECONNREFUSED secret-host:5432');
};

beforeEach(() => {
  mock.method(pool, 'query', dbDown);
  mock.method(pool, 'connect', dbDown);
  mock.method(console, 'error', () => {});
  mock.method(console, 'log', () => {});
});
afterEach(() => mock.restoreAll());

const send = async (handler, overrides) => {
  const res = {
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    set: () => res,
  };
  await runHandler(
    handler,
    {
      user: { id: ID },
      params: { id: ID },
      query: {},
      headers: { 'accept-language': 'en' },
      on() {},
      removeListener() {},
      ...overrides,
    },
    res,
  );
  return res;
};

const png = {
  buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  mimetype: 'image/png',
};

// The frontend shows `message` as is, so each endpoint keeps its own wording.
const cases = [
  [entries.getJournalEntries, {}, 500, 'Error loading the journal.'],
  [entries.postJournalEntry, { body: { content: 'x' } }, 500, 'Could not save the entry.'],
  [entries.deleteJournalEntry, {}, 500, 'Could not delete the entry.'],
  [entries.patchJournalEntryTopics, { body: { topics: [] } }, 500, 'Could not update the topics.'],
  [entries.getSavedSources, { query: { kind: 'book' } }, 500, 'Could not load your saved sources.'],
  [entries.getJournalMemory, {}, 500, 'Could not load your entries from this day.'],
  [topics.getCustomTopics, {}, 500, 'Could not load your topics.'],
  [topics.postCustomTopic, { body: { name: 'Family' } }, 500, 'Could not create the topic.'],
  [topics.patchCustomTopic, { body: { name: 'Family' } }, 500, 'Could not rename the topic.'],
  [topics.removeCustomTopic, {}, 500, 'Could not delete the topic.'],
  [threads.getJournalThreads, {}, 500, 'Could not load your threads.'],
  [threads.postJournalThread, { body: { entryId: ID, name: 'x' } }, 500, 'Could not start the thread.'],
  [threads.postJournalThreadStep, { body: { content: 'x' } }, 500, 'Could not save the entry.'],
  [threads.patchJournalThread, { body: { name: 'x' } }, 500, 'Could not update the thread.'],
  [threads.deleteJournalThread, {}, 500, 'Could not delete the thread.'],
  [ideas.getWritingIdeas, {}, 500, 'Could not load your writing ideas.'],
  [ideas.postWritingIdea, { body: { content: 'x' } }, 500, 'Could not save the idea.'],
  [ideas.patchWritingIdea, { body: { content: 'x' } }, 500, 'Could not update the idea.'],
  [ideas.deleteWritingIdea, {}, 500, 'Could not delete the idea.'],
  [
    ideas.restoreWritingIdea,
    { body: { content: 'x', createdAt: '2026-12-01T09:00:00.000Z' } },
    500,
    'Could not bring the idea back.',
  ],
  [summaries.getCurrentJournalSummary, {}, 500, 'Error loading the summary.'],
  [summaries.postCurrentJournalSummary, {}, 500, 'Error creating the summary.'],
  [summaries.postCurrentJournalSummaryRevision, {}, 500, 'Could not revise the summary.'],
  [compass.getCompass, {}, 500, 'Could not load your Compass.'],
  [compass.postCompassItem, { body: { kind: 'goal', content: 'x' } }, 500, 'Could not save to your Compass.'],
  [compass.patchCompassItem, { body: { content: 'x' } }, 500, 'Could not save to your Compass.'],
  [compass.deleteCompassItemForUser, {}, 500, 'Could not remove it from your Compass.'],
  [compass.acceptCompassSuggestion, {}, 500, 'Could not update the suggestion.'],
  [compass.dismissCompassSuggestion, {}, 500, 'Could not update the suggestion.'],
  [frontMatter.getMeditationFrontMatter, {}, 500, 'Could not load the front matter.'],
  [frontMatter.patchMeditationFrontMatter, { body: { title: 'x' } }, 500, 'Could not save the front matter.'],
  [unblocks.getSessionUnblocks, {}, 500, 'Could not load the unlocked sessions.'],
  [unblocks.postSessionUnblock, { body: { sessionId: 4, code: 'X' } }, 500, 'Could not save the unlock.'],
  [getPublicStats, {}, 500, 'Stats are unavailable right now.'],
  [
    postJournalTranscription,
    { file: png, db: memoryRateLimitDb(), llm: failingLlm('llm_unavailable') },
    502,
    'Could not transcribe the image.',
  ],
];

for (const [handler, req, status, message] of cases) {
  test(`an unexpected failure answers ${status} "${message}"`, async () => {
    const res = await send(handler, req);
    assert.equal(res.statusCode, status);
    assert.deepEqual(Object.keys(res.body).sort(), ['code', 'message']);
    assert.equal(res.body.message, message);
  });
}

test('a duplicate custom topic name is a 409, not a 500', async () => {
  const duplicate = async (sql) => {
    if (/COUNT/.test(sql)) return { rows: [{ count: 1 }] };
    throw Object.assign(new Error('duplicate key'), { code: '23505' });
  };
  mock.method(pool, 'query', duplicate);

  const res = await send(topics.postCustomTopic, { body: { name: 'Family' } });

  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, {
    code: 'topic_name_duplicate',
    message: 'You already have a topic with that name.',
  });
});
