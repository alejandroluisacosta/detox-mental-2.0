import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import { apiFetch } from '../../api/client.js';
import { emitToast } from '../../lib/toastBus.js';
import { threadsPagePath } from '../../data/journalThreads.js';
import JournalThreads from './JournalThreads.jsx';

const mockUseAuth = vi.fn();
const mockUseDemoMode = vi.fn();

vi.mock('../../Context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../Context/DemoModeContext.jsx', () => ({
  useDemoMode: () => mockUseDemoMode(),
}));

vi.mock('../../Components/Navigation/Navigation.jsx', () => ({
  default: () => null,
}));

vi.mock('../../Context/JournalTopicsContext.jsx', () => ({
  useJournalTopics: () => ({
    customTopics: [],
    allTopics: ['work', 'reflection', 'wisdom', 'books', 'podcasts'],
    status: 'ready',
  }),
}));

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));
vi.mock('../../lib/toastBus.js', () => ({ emitToast: vi.fn() }));

const step = (threadId, name, n, content, createdAt) => ({
  id: `${threadId}-s${n}`,
  content,
  topics: [],
  createdAt,
  source: null,
  thread: { id: threadId, name, step: n },
});

const job = {
  id: 't1',
  name: 'Quit my job in 2027?',
  topics: ['work', 'worries'],
  createdAt: '2026-12-18T10:00:00.000Z',
  latestActivityAt: '2026-12-18T10:00:00.000Z',
  stepCount: 1,
  steps: [step('t1', 'Quit my job in 2027?', 1, 'Is this really my last year?', '2026-12-18T10:00:00.000Z')],
};

const video = {
  id: 't2',
  name: 'Family trip video',
  topics: ['reflection'],
  createdAt: '2026-10-12T10:00:00.000Z',
  latestActivityAt: '2026-10-28T10:00:00.000Z',
  stepCount: 3,
  steps: [
    step('t2', 'Family trip video', 1, 'An AI that turns trip photos into a video.', '2026-10-12T10:00:00.000Z'),
    step('t2', 'Family trip video', 2, 'One link per trip, no accounts.', '2026-10-20T10:00:00.000Z'),
    step('t2', 'Family trip video', 3, 'Few photos, good music, faces.', '2026-10-28T10:00:00.000Z'),
  ],
};

const brother = {
  id: 't3',
  name: 'Talk to my brother again',
  topics: ['interpersonal'],
  createdAt: '2026-09-02T10:00:00.000Z',
  latestActivityAt: '2026-09-16T10:00:00.000Z',
  stepCount: 2,
  steps: [
    step('t3', 'Talk to my brother again', 1, 'I always start with what he did.', '2026-09-02T10:00:00.000Z'),
    step('t3', 'Talk to my brother again', 2, 'Start with what I miss instead.', '2026-09-16T10:00:00.000Z'),
  ],
};

const signedIn = () => mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });

const serveThreads = (threads, { onStep, onPatch, onDelete, onSearch } = {}) => {
  apiFetch.mockImplementation((path, options = {}) => {
    if (path === '/auth/me/journal-threads' && !options.method) {
      return Promise.resolve({ ok: true, json: async () => ({ threads }) });
    }
    const [base, query] = path.split('?');
    if (base === '/auth/me/journal-threads' && query && !options.method && onSearch) {
      return onSearch(new URLSearchParams(query).get('q'));
    }
    const match = path.match(/^\/auth\/me\/journal-threads\/([^/]+)\/steps$/);
    if (match && options.method === 'POST' && onStep) {
      return onStep(match[1], options.body);
    }
    const patch = path.match(/^\/auth\/me\/journal-threads\/([^/]+)$/);
    if (patch && options.method === 'PATCH' && onPatch) {
      return onPatch(patch[1], options.body);
    }
    if (patch && options.method === 'DELETE' && onDelete) {
      return onDelete(patch[1]);
    }
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  });
};

const renderThreads = (path = '/journal/threads') => {
  writeStoredLocale('en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocaleProvider>
        <JournalThreads />
      </LocaleProvider>
    </MemoryRouter>,
  );
};

const cardNames = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

const cardOf = (name) => screen.getByRole('heading', { level: 2, name }).closest('li');

const openCard = (name) => fireEvent.click(within(cardOf(name)).getAllByRole('button')
  .find((button) => button.hasAttribute('aria-expanded')));

const isExpanded = (name) =>
  within(cardOf(name)).getAllByRole('button')
    .find((button) => button.hasAttribute('aria-expanded'))
    .getAttribute('aria-expanded') === 'true';

const ensureOpen = (name) => {
  if (!isExpanded(name)) openCard(name);
};

const found = (...threads) => Promise.resolve({ ok: true, json: async () => ({ threads }) });

const search = (value) =>
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search your threads' }), {
    target: { value },
  });

let scrolled;
const originalScrollIntoView = Element.prototype.scrollIntoView;
const setReducedMotion = (reduce) => {
  window.matchMedia = vi.fn((query) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
};

const requests = (method) =>
  apiFetch.mock.calls.filter(([, options]) => options?.method === method);
const writes = () =>
  apiFetch.mock.calls.filter(([, options]) => (options?.method ?? 'GET') !== 'GET');

describe('JournalThreads page', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    apiFetch.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView(options) {
      scrolled.push({ element: this, options });
    };
    setReducedMotion(false);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Element.prototype.scrollIntoView = originalScrollIntoView;
    delete window.matchMedia;
  });

  test('prompts guests to log in and loads nothing', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });

    renderThreads();

    expect(screen.getByText(/Sign in to see your threads/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('shows a spinner while the threads load', () => {
    signedIn();
    apiFetch.mockReturnValue(new Promise(() => {}));

    renderThreads();

    expect(screen.getByText('Loading threads…')).toBeTruthy();
    expect(document.querySelector('.loading-status__spinner')).toBeTruthy();
  });

  test('tells a user with no threads where to start one', async () => {
    signedIn();
    serveThreads([]);

    renderThreads();

    expect(await screen.findByText(/You have no threads yet/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Start one from History/i })).toHaveAttribute(
      'href',
      '/journal/history',
    );
  });

  test('demo mode loads no threads and shows no thread actions', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: true, toggleDemoMode: vi.fn() });

    renderThreads();

    expect(apiFetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Your next step' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('lists threads most recently active first, each with Topics, name, Step count, activity and first Step', async () => {
    signedIn();
    serveThreads([job, video, brother]);

    renderThreads();

    await screen.findByRole('heading', { name: job.name });
    expect(cardNames()).toEqual([job.name, video.name, brother.name]);

    const card = within(cardOf(video.name));
    expect(card.getByText('Reflection')).toBeTruthy();
    expect(card.getByText(/3 steps · last activity Oct 28, 2026/)).toBeTruthy();
    expect(card.getByText(video.steps[0].content)).toBeTruthy();
    expect(within(cardOf(job.name)).getByText(/1 step · last activity Dec 18, 2026/)).toBeTruthy();
  });

  test('a collapsed card shows only its first Step; tapping it reveals the rest of the line', async () => {
    signedIn();
    serveThreads([job, video, brother]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    expect(within(cardOf(video.name)).queryByText(video.steps[2].content)).toBeNull();

    openCard(video.name);

    const card = within(cardOf(video.name));
    expect(isExpanded(video.name)).toBe(true);
    expect(card.getByText(video.steps[1].content)).toBeTruthy();
    expect(card.getByText(video.steps[2].content)).toBeTruthy();
    expect(card.getByRole('button', { name: 'Your next step' })).toBeTruthy();
  });

  test('opening another card closes the first, and tapping an open card closes it', async () => {
    signedIn();
    serveThreads([job, video, brother]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    openCard(video.name);
    openCard(brother.name);

    expect(isExpanded(video.name)).toBe(false);
    expect(isExpanded(brother.name)).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Your next step' })).toHaveLength(1);
    await waitFor(() =>
      expect(within(cardOf(video.name)).queryByText(video.steps[2].content)).toBeNull(),
    );

    openCard(brother.name);
    expect(isExpanded(brother.name)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Your next step' })).toBeNull();
  });

  test('expanding scrolls smoothly to the dot after the card opens', async () => {
    signedIn();
    serveThreads([job, video]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    openCard(video.name);

    await waitFor(() => expect(scrolled).toHaveLength(1));
    const [{ element, options }] = scrolled;
    expect(cardOf(video.name).contains(element)).toBe(true);
    expect(options.behavior).toBe('smooth');
  });

  test('with reduced motion the scroll to the dot jumps instead of animating', async () => {
    setReducedMotion(true);
    signedIn();
    serveThreads([job, video]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    openCard(video.name);

    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect(cardOf(video.name).contains(scrolled[0].element)).toBe(true);
    expect(scrolled[0].options.behavior).toBe('auto');
  });

  test('rename, delete and Topics controls appear only on the open card', async () => {
    signedIn();
    serveThreads([job, video]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });
    const controls = (name) =>
      ['Edit topics', 'Rename thread', 'Delete thread'].filter((label) =>
        within(cardOf(name)).queryByRole('button', { name: label }),
      );

    expect(controls(job.name)).toEqual([]);
    expect(controls(video.name)).toEqual([]);

    openCard(video.name);
    expect(controls(video.name)).toEqual(['Edit topics', 'Rename thread', 'Delete thread']);
    expect(controls(job.name)).toEqual([]);

    openCard(video.name);
    expect(controls(video.name)).toEqual([]);
  });

  test('the dot opens an inline composer with no Topic chips that refuses an empty Step', async () => {
    signedIn();
    serveThreads([job, video]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });
    openCard(video.name);

    const card = within(cardOf(video.name));
    fireEvent.click(card.getByRole('button', { name: 'Your next step' }));

    const draft = card.getByRole('textbox', { name: /Next step of Family trip video/ });
    expect(card.queryByRole('button', { name: 'Reflection' })).toBeNull();
    expect(card.getByRole('button', { name: 'COMPLETE' })).toBeDisabled();

    fireEvent.change(draft, { target: { value: '   \n ' } });
    expect(card.getByRole('button', { name: 'COMPLETE' })).toBeDisabled();
    fireEvent.click(card.getByRole('button', { name: 'COMPLETE' }));
    expect(writes()).toEqual([]);
  });

  test('Cancel closes the composer without saving', async () => {
    signedIn();
    serveThreads([job, video]);
    renderThreads();
    await screen.findByRole('heading', { name: video.name });
    openCard(video.name);

    const card = within(cardOf(video.name));
    fireEvent.click(card.getByRole('button', { name: 'Your next step' }));
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Try it by hand first.' } });
    fireEvent.click(card.getByRole('button', { name: 'Cancel' }));

    expect(card.queryByRole('textbox')).toBeNull();
    expect(writes()).toEqual([]);
    expect(card.queryByText('Try it by hand first.')).toBeNull();
  });

  describe('an unsaved Step', () => {
    const dot = (name) => within(cardOf(name)).getByRole('button', { name: 'Your next step' });
    const draftOf = (name) => within(cardOf(name)).getByRole('textbox');
    const write = (name, value) => {
      ensureOpen(name);
      fireEvent.click(dot(name));
      fireEvent.change(draftOf(name), { target: { value } });
    };

    beforeEach(async () => {
      signedIn();
      serveThreads([job, video, brother]);
      renderThreads();
      await screen.findByRole('heading', { name: video.name });
    });

    test('survives tapping the dot again', () => {
      write(video.name, 'Half a thought');

      fireEvent.click(dot(video.name));

      expect(draftOf(video.name)).toHaveValue('Half a thought');
    });

    test('is still there when the card is collapsed by its summary and reopened', async () => {
      write(video.name, 'Half a thought');

      fireEvent.click(within(cardOf(video.name)).getByText(video.steps[0].content));
      expect(isExpanded(video.name)).toBe(false);
      await waitFor(() => expect(within(cardOf(video.name)).queryByRole('textbox')).toBeNull());
      openCard(video.name);

      expect(draftOf(video.name)).toHaveValue('Half a thought');
    });

    test('stays with its own thread while another Step is written, and COMPLETE sends the open one', async () => {
      write(video.name, 'For the video');
      write(brother.name, 'For my brother');
      expect(draftOf(brother.name)).toHaveValue('For my brother');

      openCard(video.name);
      expect(draftOf(video.name)).toHaveValue('For the video');
      serveThreads([], {
        onStep: (id, body) =>
          Promise.resolve({
            ok: true,
            json: async () => ({
              entry: step(id, video.name, 4, body.content, '2026-12-24T09:00:00.000Z'),
            }),
          }),
      });
      fireEvent.click(within(cardOf(video.name)).getByRole('button', { name: 'COMPLETE' }));

      await waitFor(() => expect(within(cardOf(video.name)).getByText('Step 4')).toBeTruthy());
      expect(writes()).toEqual([
        ['/auth/me/journal-threads/t2/steps', { method: 'POST', body: { content: 'For the video' } }],
      ]);
      expect(within(cardOf(video.name)).queryByRole('textbox')).toBeNull();
      openCard(brother.name);
      expect(draftOf(brother.name)).toHaveValue('For my brother');
    });

    test('is discarded by Cancel, so the dot opens an empty composer', () => {
      write(video.name, 'Half a thought');

      fireEvent.click(within(cardOf(video.name)).getByRole('button', { name: 'Cancel' }));
      fireEvent.click(dot(video.name));

      expect(draftOf(video.name)).toHaveValue('');
    });

    test('an empty composer does not come back when its card is reopened', async () => {
      write(video.name, '  ');

      openCard(video.name);
      await waitFor(() => expect(within(cardOf(video.name)).queryByRole('textbox')).toBeNull());
      openCard(video.name);

      expect(within(cardOf(video.name)).queryByRole('textbox')).toBeNull();
    });
  });

  test('COMPLETE posts the Step, appends it to the line and moves the thread to the top', async () => {
    signedIn();
    const sent = [];
    serveThreads([job, video, brother], {
      onStep: (threadId, body) => {
        sent.push({ threadId, body });
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            entry: step('t3', brother.name, 3, body.content, '2026-12-24T09:00:00.000Z'),
          }),
        });
      },
    });
    renderThreads();
    await screen.findByRole('heading', { name: brother.name });
    openCard(brother.name);

    const card = within(cardOf(brother.name));
    fireEvent.click(card.getByRole('button', { name: 'Your next step' }));
    fireEvent.change(card.getByRole('textbox'), { target: { value: '  I texted him about the match.  ' } });
    fireEvent.click(card.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() => expect(cardNames()[0]).toBe(brother.name));
    expect(sent).toEqual([{ threadId: 't3', body: { content: 'I texted him about the match.' } }]);
    expect(cardNames()).toEqual([brother.name, job.name, video.name]);

    const moved = within(cardOf(brother.name));
    expect(moved.getByText('I texted him about the match.')).toBeTruthy();
    expect(moved.getByText('Step 3')).toBeTruthy();
    expect(moved.getByText(/3 steps · last activity Dec 24, 2026/)).toBeTruthy();
    expect(moved.queryByRole('textbox')).toBeNull();
    expect(isExpanded(brother.name)).toBe(true);
  });

  test('a failed save keeps the composer open with the draft', async () => {
    signedIn();
    serveThreads([job, video], {
      onStep: () => Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'boom' }) }),
    });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });
    openCard(video.name);

    const card = within(cardOf(video.name));
    fireEvent.click(card.getByRole('button', { name: 'Your next step' }));
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Keep me.' } });
    fireEvent.click(card.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() => expect(card.getByRole('button', { name: 'COMPLETE' })).not.toBeDisabled());
    expect(card.getByRole('textbox')).toHaveValue('Keep me.');
    expect(cardNames()).toEqual([job.name, video.name]);
  });

  test('a link to a thread opens the page with that thread already expanded', async () => {
    signedIn();
    serveThreads([job, video, brother]);

    renderThreads(threadsPagePath('t3'));

    await screen.findByRole('heading', { name: brother.name });
    expect(isExpanded(brother.name)).toBe(true);
    expect(isExpanded(job.name)).toBe(false);
    expect(within(cardOf(brother.name)).getByText(brother.steps[1].content)).toBeTruthy();
    await waitFor(() => expect(scrolled.some(({ element }) => cardOf(brother.name).contains(element))).toBe(true));
  });

  const chipsOf = (name) =>
    within(within(cardOf(name)).getByRole('list', { name: 'Thread topics' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  const editTopicsOf = (name) => {
    ensureOpen(name);
    fireEvent.click(within(cardOf(name)).getByRole('button', { name: 'Edit topics' }));
    return within(screen.getByRole('dialog', { name: 'Edit topics' }));
  };

  // Answers the PATCH the way the API does: every Step retagged, orphaned Sources gone.
  const retag = (thread, sent) => (threadId, body) => {
    sent.push({ threadId, body });
    const steps = thread.steps.map((s) => ({
      ...s,
      topics: body.topics,
      source: s.source && body.topics.includes('books') ? s.source : null,
    }));
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ thread: { ...thread, topics: body.topics, steps } }),
    });
  };

  const reading = {
    ...video,
    id: 't4',
    name: 'Read Seneca',
    topics: ['books'],
    stepCount: 1,
    steps: [
      {
        ...step('t4', 'Read Seneca', 1, 'On the shortness of life.', '2026-10-12T10:00:00.000Z'),
        source: { kind: 'book', title: 'De Brevitate Vitae', author: 'Seneca' },
      },
    ],
  };

  test('the pencil edits the thread Topics and the card shows the new chips in place', async () => {
    signedIn();
    const sent = [];
    serveThreads([job, video], { onPatch: retag(video, sent) });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    const dialog = editTopicsOf(video.name);
    expect(dialog.getByRole('button', { name: 'Reflection' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(dialog.getByRole('button', { name: 'Reflection' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Wisdom' }));
    fireEvent.click(dialog.getByRole('button', { name: 'SAVE' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([{ threadId: 't2', body: { topics: ['wisdom'] } }]);
    expect(chipsOf(video.name)).toEqual(['Wisdom']);
    expect(cardNames()).toEqual([job.name, video.name]);
    expect(isExpanded(video.name)).toBe(true);
  });

  test('removing Books from a thread whose Step cites a book warns first', async () => {
    signedIn();
    const sent = [];
    serveThreads([reading], { onPatch: retag(reading, sent) });
    renderThreads();
    await screen.findByRole('heading', { name: reading.name });

    const dialog = editTopicsOf(reading.name);
    fireEvent.click(dialog.getByRole('button', { name: 'Books' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Work' }));
    fireEvent.click(dialog.getByRole('button', { name: 'SAVE' }));

    const warning = within(screen.getByRole('dialog', { name: 'Remove Books?' }));
    expect(warning.getByText(/De Brevitate Vitae · Seneca/)).toBeTruthy();
    fireEvent.click(warning.getByRole('button', { name: 'CANCEL' }));
    expect(sent).toEqual([]);

    fireEvent.click(dialog.getByRole('button', { name: 'SAVE' }));
    fireEvent.click(screen.getByRole('button', { name: 'REMOVE' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([{ threadId: 't4', body: { topics: ['work'] } }]);
    expect(chipsOf(reading.name)).toEqual(['Work']);
  });

  test('a failed Topic save keeps the editor open and the old chips', async () => {
    signedIn();
    serveThreads([video], {
      onPatch: () => Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'boom' }) }),
    });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    const dialog = editTopicsOf(video.name);
    fireEvent.click(dialog.getByRole('button', { name: 'Wisdom' }));
    fireEvent.click(dialog.getByRole('button', { name: 'SAVE' }));

    await waitFor(() => expect(dialog.getByRole('button', { name: 'SAVE' })).not.toBeDisabled());
    expect(chipsOf(video.name)).toEqual(['Reflection']);
  });

  test('searching lists only the threads the server matches, and clearing lists all again', async () => {
    signedIn();
    const queries = [];
    serveThreads([job, video, brother], {
      onSearch: (q) => {
        queries.push(q);
        return found(brother);
      },
    });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    search(' what I miss & more ');

    await waitFor(() => expect(cardNames()).toEqual([brother.name]));
    expect(queries).toEqual(['what I miss & more']);

    search('');
    expect(cardNames()).toEqual([job.name, video.name, brother.name]);
  });

  test('a search that finds nothing says so, not that there are no threads', async () => {
    signedIn();
    serveThreads([job, video], { onSearch: () => found() });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    search('zebra');

    expect(await screen.findByText('No thread matches “zebra”')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.queryByText(/You have no threads yet/i)).toBeNull();
    expect(screen.getByRole('searchbox')).toHaveValue('zebra');

    search('');
    expect(screen.queryByText(/No thread matches/)).toBeNull();
    expect(cardNames()).toEqual([job.name, video.name]);
  });

  test('a slow answer to an earlier search does not replace the current one', async () => {
    signedIn();
    let answerSlow;
    serveThreads([job, video, brother], {
      onSearch: (q) =>
        q === 'trip'
          ? new Promise((resolve) => {
              answerSlow = () => resolve({ ok: true, json: async () => ({ threads: [video] }) });
            })
          : found(brother),
    });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    search('trip');
    await waitFor(() => expect(answerSlow).toBeTypeOf('function'));
    search('brother');
    await waitFor(() => expect(cardNames()).toEqual([brother.name]));
    await act(async () => answerSlow());

    expect(cardNames()).toEqual([brother.name]);
  });

  test('a draft survives its thread being searched away and back', async () => {
    signedIn();
    serveThreads([job, video], { onSearch: () => found(job) });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });
    openCard(video.name);
    fireEvent.click(within(cardOf(video.name)).getByRole('button', { name: 'Your next step' }));
    fireEvent.change(within(cardOf(video.name)).getByRole('textbox'), {
      target: { value: 'Half a thought' },
    });

    search('job');
    await waitFor(() => expect(cardNames()).toEqual([job.name]));
    search('');

    expect(within(cardOf(video.name)).getByRole('textbox')).toHaveValue('Half a thought');
  });

  test('a failed search says so and keeps every thread listed', async () => {
    signedIn();
    serveThreads([job, video], {
      onSearch: () =>
        Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'search boom' }) }),
    });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    search('trip');

    await waitFor(() => expect(emitToast).toHaveBeenCalledWith('search boom'));
    expect(cardNames()).toEqual([job.name, video.name]);
    expect(screen.queryByText(/No thread matches/)).toBeNull();
  });
});

const renamed = (thread, name) => ({
  ...thread,
  name,
  steps: thread.steps.map((s) => ({ ...s, thread: { ...s.thread, name } })),
});

const answer = (body) => Promise.resolve({ ok: true, json: async () => body });
const refuse = (message) =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({ message }) });

const startRename = (name, next) => {
  ensureOpen(name);
  fireEvent.click(within(cardOf(name)).getByRole('button', { name: 'Rename thread' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: next } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'SAVE' }));
};

const askDelete = (name) => {
  ensureOpen(name);
  fireEvent.click(within(cardOf(name)).getByRole('button', { name: 'Delete thread' }));
  return screen.getByRole('dialog');
};

describe('renaming and deleting a thread', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    emitToast.mockReset();
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    signedIn();
  });

  afterEach(cleanup);

  test('renaming sends the trimmed name and shows it in place, with the list order kept', async () => {
    serveThreads([job, video], {
      onPatch: (id, body) => answer({ thread: renamed(video, body.name) }),
    });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    openCard(video.name);
    fireEvent.click(within(cardOf(video.name)).getByRole('button', { name: 'Rename thread' }));
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue(video.name);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    startRename(video.name, '  Trip film  ');

    await waitFor(() => expect(cardNames()).toEqual([job.name, 'Trip film']));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests('PATCH')).toEqual([
      ['/auth/me/journal-threads/t2', { method: 'PATCH', body: { name: 'Trip film' } }],
    ]);
  });

  test('a failed rename says so, keeps the old name and keeps the typed one to retry', async () => {
    serveThreads([job], { onPatch: () => refuse('rename boom') });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    startRename(job.name, 'Stay at my job');

    await waitFor(() => expect(emitToast).toHaveBeenCalledWith('rename boom'));
    expect(cardOf(job.name)).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue('Stay at my job');
  });

  test('a Step saved after a rename keeps the new name', async () => {
    let saveStep;
    serveThreads([job], {
      onStep: (id) =>
        new Promise((resolve) => {
          saveStep = () =>
            resolve({
              ok: true,
              json: async () => ({ entry: step(id, 'Stay', 2, 'Next', '2026-12-20T10:00:00.000Z') }),
            });
        }),
      onPatch: () => answer({ thread: renamed(job, 'Stay') }),
    });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });
    openCard(job.name);
    fireEvent.click(within(cardOf(job.name)).getByRole('button', { name: 'Your next step' }));
    fireEvent.change(within(cardOf(job.name)).getByRole('textbox'), { target: { value: 'Next' } });
    fireEvent.click(within(cardOf(job.name)).getByRole('button', { name: 'COMPLETE' }));
    startRename(job.name, 'Stay');
    await waitFor(() => expect(cardNames()).toEqual(['Stay']));

    await act(async () => saveStep());

    expect(cardNames()).toEqual(['Stay']);
    expect(within(cardOf('Stay')).getByText(/2 steps/)).toBeTruthy();
  });

  test('deleting asks first, then removes the card', async () => {
    serveThreads([job, video], { onDelete: () => Promise.resolve({ ok: true, status: 204 }) });
    renderThreads();
    await screen.findByRole('heading', { name: video.name });

    const cancelled = askDelete(video.name);
    fireEvent.click(within(cancelled).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests('DELETE')).toEqual([]);

    const dialog = askDelete(video.name);
    expect(within(dialog).getByText(/entries stay in your History/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'DELETE' }));

    await waitFor(() => expect(cardNames()).toEqual([job.name]));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests('DELETE')).toEqual([['/auth/me/journal-threads/t2', { method: 'DELETE' }]]);
  });

  test('deleting the only thread leaves the empty state', async () => {
    serveThreads([job], { onDelete: () => Promise.resolve({ ok: true, status: 204 }) });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    fireEvent.click(within(askDelete(job.name)).getByRole('button', { name: 'DELETE' }));

    expect(await screen.findByText(/You have no threads yet/)).toBeTruthy();
  });

  test('a failed delete says so and keeps the thread', async () => {
    serveThreads([job], { onDelete: () => refuse('delete boom') });
    renderThreads();
    await screen.findByRole('heading', { name: job.name });

    fireEvent.click(within(askDelete(job.name)).getByRole('button', { name: 'DELETE' }));

    await waitFor(() => expect(emitToast).toHaveBeenCalledWith('delete boom'));
    expect(cardNames()).toEqual([job.name]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
