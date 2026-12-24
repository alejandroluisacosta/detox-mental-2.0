// Mirrors MAX_THREAD_NAME_CHARS in the backend journal-threads controller.
export const MAX_THREAD_NAME_LENGTH = 80;

export const firstLineOf = (content) =>
  (String(content ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '').slice(0, MAX_THREAD_NAME_LENGTH);

export const THREAD_QUERY_PARAM = 'thread';

/** The main composer in thread mode, adding the next Step to `threadId`. */
export const threadComposerPath = (threadId) =>
  `/journal?${new URLSearchParams({ [THREAD_QUERY_PARAM]: threadId })}`;

export const THREADS_PAGE_PATH = '/journal/threads';

/** The Threads page with `threadId` already expanded. */
export const threadsPagePath = (threadId) =>
  `${THREADS_PAGE_PATH}?${new URLSearchParams({ [THREAD_QUERY_PARAM]: threadId })}`;
