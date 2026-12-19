import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JournalTopicsProvider, useJournalTopics } from './JournalTopicsContext.jsx';
import { LocaleProvider } from './LocaleContext.jsx';

vi.mock('./AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 'u1' }, status: 'ready' }),
}));

const Probe = () => {
  const { customTopics, deleteTopic } = useJournalTopics();
  return (
    <div>
      <ul>
        {customTopics.map((topic) => (
          <li key={topic.id}>{topic.name}</li>
        ))}
      </ul>
      <button type="button" onClick={() => deleteTopic('t1').catch(() => {})}>
        delete t1
      </button>
    </div>
  );
};

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body ?? {},
});

describe('JournalTopicsProvider deleteTopic', () => {
  let requests;
  let deleteStatus;

  beforeEach(() => {
    requests = [];
    deleteStatus = 204;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, options = {}) => {
        requests.push({ url: String(url), method: options.method ?? 'GET' });
        if (options.method === 'DELETE') return jsonResponse(deleteStatus);
        return jsonResponse(200, {
          topics: [
            { id: 't1', name: 'Family', entryCount: 2 },
            { id: 't2', name: 'Gym', entryCount: 0 },
          ],
        });
      }),
    );
    render(
      <LocaleProvider>
        <JournalTopicsProvider>
          <Probe />
        </JournalTopicsProvider>
      </LocaleProvider>,
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  test('sends DELETE for that topic id and drops it from the list', async () => {
    await screen.findByText('Family');

    fireEvent.click(screen.getByRole('button', { name: 'delete t1' }));

    await waitFor(() => expect(screen.queryByText('Family')).toBeNull());
    expect(screen.getByText('Gym')).toBeTruthy();
    const sent = requests.find((r) => r.method === 'DELETE');
    expect(sent.url).toMatch(/\/auth\/me\/journal-topics\/t1$/);
  });

  test('drops a topic the server no longer has when the delete returns 404', async () => {
    deleteStatus = 404;
    await screen.findByText('Family');

    fireEvent.click(screen.getByRole('button', { name: 'delete t1' }));

    await waitFor(() => expect(screen.queryByText('Family')).toBeNull());
  });

  test('keeps the topic when the server fails the delete', async () => {
    deleteStatus = 500;
    await screen.findByText('Family');

    fireEvent.click(screen.getByRole('button', { name: 'delete t1' }));

    await waitFor(() => expect(requests.some((r) => r.method === 'DELETE')).toBe(true));
    expect(screen.getByText('Family')).toBeTruthy();
  });
});
