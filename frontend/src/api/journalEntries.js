import { apiFetch } from './client.js';

const ENTRIES_PATH = '/auth/me/journal-entries';

/**
 * Save a journal entry. `prompt` is the question the entry answers (Write
 * composer); plain entries leave it out. Resolves to the saved entry and
 * throws with the server's message (or an empty one) when saving fails.
 */
export const saveJournalEntry = async ({ content, topics = [], prompt }) => {
  const body = prompt ? { content, topics, prompt } : { content, topics };
  const res = await apiFetch(ENTRIES_PATH, { method: 'POST', body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '');
  return data.entry ?? null;
};
