import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listJournalEntriesInRange } from './journalSummaries.service.js';
import { buildSummaryMessages } from './prompts.js';
import { memoryJournalDb } from '../journalEntries/journalEntries.testDb.js';

const WINDOW = ['2026-12-01T00:00:00.000Z', '2026-12-08T00:00:00.000Z'];
const BOOK = { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius', episode: null };

test('in-range entries carry their Source, or null, within the window and the user', async () => {
  const db = memoryJournalDb();
  db.seedEntry({ id: 'mine-book', userId: 'a', createdAt: '2026-12-02T10:00:00.000Z', source: BOOK });
  db.seedEntry({ id: 'mine-plain', userId: 'a', createdAt: '2026-12-03T10:00:00.000Z' });
  db.seedEntry({ id: 'too-early', userId: 'a', createdAt: '2026-11-30T10:00:00.000Z', source: BOOK });
  db.seedEntry({ id: 'too-late', userId: 'a', createdAt: '2026-12-08T00:00:00.000Z', source: BOOK });
  db.seedEntry({ id: 'theirs', userId: 'b', createdAt: '2026-12-04T10:00:00.000Z', source: BOOK });

  const entries = await listJournalEntriesInRange('a', ...WINDOW, db);

  assert.deepEqual(
    entries.map((e) => [e.id, e.source]),
    [
      ['mine-book', { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' }],
      ['mine-plain', null],
    ],
  );
});

test('a podcast Source comes back as show and episode', async () => {
  const db = memoryJournalDb();
  db.seedEntry({
    userId: 'a',
    createdAt: '2026-12-02T10:00:00.000Z',
    source: { kind: 'podcast', title: 'Founders', author: null, episode: '#380' },
  });
  const [entry] = await listJournalEntriesInRange('a', ...WINDOW, db);
  assert.deepEqual(entry.source, { kind: 'podcast', show: 'Founders', episode: '#380' });
});

const userMessage = (entries) =>
  buildSummaryMessages({ entries, weekStart: '2026-12-01', weekEnd: '2026-12-07', locale: 'en' })[1].content;

const entry = (id, source) => ({
  id,
  content: `text-${id}`,
  topics: [],
  createdAt: '2026-12-02T10:00:00.000Z',
  source,
});

test('the model input names the book of an entry that has a Source', () => {
  const input = userMessage([
    entry('e1', { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' }),
  ]);
  assert.match(input, /Meditations/);
  assert.match(input, /Marcus Aurelius/);
});

test('the model input names the podcast show and episode', () => {
  const input = userMessage([entry('e1', { kind: 'podcast', show: 'Founders', episode: '#380' })]);
  assert.match(input, /Founders/);
  assert.match(input, /#380/);
});

test('an entry without a Source produces the same block as before', () => {
  const withNull = userMessage([entry('e1', null)]);
  const withoutKey = userMessage([{ ...entry('e1'), source: undefined }]);
  assert.equal(withNull, withoutKey);
  assert.doesNotMatch(withNull, /source/i);
});

test('empty Source fields are left out of the input', () => {
  const input = userMessage([entry('e1', { kind: 'book', title: 'Meditations', author: null })]);
  assert.match(input, /Meditations/);
  assert.doesNotMatch(input, /null|undefined/);
});
