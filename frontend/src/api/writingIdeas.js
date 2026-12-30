import { apiFetch } from './client.js';

/**
 * Writing Ideas endpoints. A failed response throws an Error whose
 * `serverMessage` is the server's localised message, if it sent one; network
 * errors reject as they come from fetch (no `serverMessage`).
 */

const IDEAS_PATH = '/auth/me/writing-ideas';

const failure = async (res) => {
  const data = await res.json().catch(() => ({}));
  const serverMessage = typeof data.message === 'string' ? data.message : '';
  return Object.assign(new Error(serverMessage || `HTTP ${res.status}`), {
    status: res.status,
    code: data.code,
    serverMessage,
  });
};

export const fetchWritingIdeas = async () => {
  const res = await apiFetch(IDEAS_PATH);
  if (!res.ok) throw await failure(res);
  const data = await res.json();
  return Array.isArray(data?.ideas) ? data.ideas : [];
};

export const createWritingIdea = async (content) => {
  const res = await apiFetch(IDEAS_PATH, { method: 'POST', body: { content } });
  if (!res.ok) throw await failure(res);
  const data = await res.json();
  return data.idea;
};

export const updateWritingIdea = async (id, content) => {
  const res = await apiFetch(`${IDEAS_PATH}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { content },
  });
  if (!res.ok) throw await failure(res);
  const data = await res.json();
  return data.idea;
};

/** Resolves with the erased idea, or null when it was already gone (404). */
export const deleteWritingIdea = async (id) => {
  const res = await apiFetch(`${IDEAS_PATH}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (res.status === 404) return null;
  if (!res.ok) throw await failure(res);
  const data = await res.json();
  return data.idea;
};

/**
 * Undo of a delete. The server keeps no copy of a deleted idea, so this sends
 * it back whole. Resolves with the restored idea, in its old position.
 */
export const restoreWritingIdea = async ({ id, content, createdAt }) => {
  const res = await apiFetch(`${IDEAS_PATH}/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    body: { content, createdAt },
  });
  if (!res.ok) throw await failure(res);
  const data = await res.json();
  return data.idea;
};
