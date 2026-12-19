import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import JournalHistory from './JournalHistory.jsx';
import { apiFetch } from '../../api/client.js';

const mockUseAuth = vi.fn();
const mockUseDemoMode = vi.fn();

vi.mock('react-router-dom', () => ({
  Link: ({ children, to }) => <a href={to}>{children}</a>,
}));

vi.mock('../../Context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../Context/DemoModeContext.jsx', () => ({
  useDemoMode: () => mockUseDemoMode(),
}));

vi.mock('../../Context/JournalTopicsContext.jsx', () => ({
  useJournalTopics: () => ({
    customTopics: [],
    allTopics: [
      'work',
      'interpersonal',
      'reflection',
      'wisdom',
      'worries',
      'meditations',
      'books',
      'podcasts',
      'private',
    ],
    status: 'ready',
    createTopic: vi.fn(),
    renameTopic: vi.fn(),
  }),
}));

vi.mock('../../Components/Navigation/Navigation.jsx', () => ({
  default: () => null,
}));

vi.mock('../../Components/CloseIcon/CloseIcon.jsx', () => ({
  default: () => null,
}));

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));
vi.mock('../../lib/toastBus.js', () => ({ emitToast: vi.fn() }));

const renderHistory = (locale = 'en') => {
  writeStoredLocale(locale);
  return render(
    <LocaleProvider>
      <JournalHistory />
    </LocaleProvider>,
  );
};

describe('JournalHistory page states', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    apiFetch.mockReset();
    mockUseDemoMode.mockReturnValue({
      demoMode: false,
      toggleDemoMode: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  test('prompts guests to log in when demo mode is off', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });

    renderHistory();

    expect(
      screen.getByText(/Sign in to see the entries saved in your journal/i),
    ).toBeTruthy();
  });

  test('renders demo entries for guests when demo mode is active', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderHistory();

    expect(
      screen.getByText(/Every time something stays ambiguous/i),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Delete entry/i)).toBeNull();
    expect(screen.queryByLabelText(/Edit topics/i)).toBeNull();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('demo mode shows a title page for a book entry and for a podcast entry', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: true, toggleDemoMode: vi.fn() });

    renderHistory();

    const kickers = [...document.querySelectorAll('.journal-source-page--view')].map(
      (page) => page.querySelector('.journal-source-page__kicker').textContent,
    );
    expect(kickers).toEqual(expect.arrayContaining(['Book', 'Podcast']));
  });

  test('shows a spinner above the auth loading copy', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'loading' });
    renderHistory();
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(document.querySelector('.loading-status__spinner')).toBeTruthy();
  });

  test('shows a spinner above the entries loading copy', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockReturnValue(new Promise(() => {}));
    renderHistory();
    expect(screen.getByText('Loading entries…')).toBeTruthy();
    expect(document.querySelector('.loading-status__spinner')).toBeTruthy();
  });

  test('opens the topics modal and saves a PATCH that updates the chips', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    const entry = {
      id: 'e1',
      content: 'A short entry.',
      topics: ['work'],
      createdAt: '2026-08-01T12:00:00.000Z',
    };

    apiFetch.mockImplementation((path, options = {}) => {
      if (options.method === 'PATCH') {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            entry: { ...entry, topics: ['work', 'reflection'] },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ entries: [entry] }),
      });
    });

    renderHistory();

    fireEvent.click(await screen.findByLabelText(/Edit topics/i));
    fireEvent.click(screen.getByRole('button', { name: 'Reflection' }));
    fireEvent.click(screen.getByRole('button', { name: 'SAVE' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/auth/me/journal-entries/e1', {
        method: 'PATCH',
        body: { topics: ['work', 'reflection'] },
      });
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.getByText('Reflection')).toBeTruthy();
  });
});

describe('JournalHistory Sources', () => {
  const showEntries = (entries) => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ entries }) });
  };
  const base = { content: 'My notes.', createdAt: '2026-08-01T12:00:00.000Z' };
  const titlePage = () => document.querySelector('.journal-source-page');

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    apiFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  test('shows a book title page between the topic chips and the entry text', async () => {
    showEntries([
      {
        ...base,
        id: 'e1',
        topics: ['books'],
        source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' },
      },
    ]);
    renderHistory();

    await screen.findByText('My notes.');
    const page = titlePage();
    expect(page.textContent).toContain('Book');
    expect(page.textContent).toContain('Meditations');
    expect(page.textContent).toContain('by Marcus Aurelius');
    expect(page.querySelector('input, textarea')).toBeNull();

    const chips = document.querySelector('.journal-history__topics');
    const text = screen.getByText('My notes.');
    expect(chips.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('shows a podcast show and episode', async () => {
    showEntries([
      {
        ...base,
        id: 'e1',
        topics: ['podcasts'],
        source: { kind: 'podcast', show: 'Founders', episode: '#312' },
      },
    ]);
    renderHistory();

    await screen.findByText('My notes.');
    expect(titlePage().textContent).toContain('Podcast');
    expect(titlePage().textContent).toContain('Founders');
    expect(titlePage().textContent).toContain('Episode #312');
  });

  test('leaves out empty lines instead of printing a dangling "by"', async () => {
    showEntries([
      { ...base, id: 'e1', topics: ['books'], source: { kind: 'book', title: 'Meditations', author: null } },
      { ...base, id: 'e2', content: 'Second.', topics: ['books'], source: { kind: 'book', title: null, author: 'Seneca' } },
      { ...base, id: 'e3', content: 'Third.', topics: ['podcasts'], source: { kind: 'podcast', show: 'Founders', episode: null } },
    ]);
    renderHistory();

    await screen.findByText('Second.');
    const [first, second, third] = [...document.querySelectorAll('.journal-source-page')].map(
      (el) => el.textContent,
    );
    expect(first).toContain('Meditations');
    expect(first).not.toMatch(/\bby\b/);
    expect(second).toContain('by Seneca');
    expect(third).toContain('Founders');
    expect(third).not.toContain('Episode');
  });

  test('renders in Spanish', async () => {
    showEntries([
      {
        ...base,
        id: 'e1',
        topics: ['books'],
        source: { kind: 'book', title: 'Meditaciones', author: 'Marco Aurelio' },
      },
    ]);
    renderHistory('es');

    await screen.findByText('My notes.');
    expect(titlePage().textContent).toContain('Libro');
    expect(titlePage().textContent).toContain('de Marco Aurelio');
  });

  test('an entry without a Source or with a null Source has no title page', async () => {
    showEntries([
      { ...base, id: 'e1', topics: ['books'], source: null },
      { ...base, id: 'e2', content: 'Plain.', topics: ['work'] },
    ]);
    renderHistory();

    await screen.findByText('Plain.');
    expect(titlePage()).toBeNull();
  });

  test('the topics editor swaps Books for Podcasts instead of selecting both', async () => {
    showEntries([{ ...base, id: 'e1', topics: ['books'], source: null }]);
    renderHistory();

    fireEvent.click(await screen.findByLabelText(/Edit topics/i));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Podcasts' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'SAVE' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/auth/me/journal-entries/e1', {
        method: 'PATCH',
        body: { topics: ['podcasts'] },
      });
    });
  });

  describe('removing the topic of an entry that has a Source', () => {
    const bookEntry = {
      ...base,
      id: 'e1',
      topics: ['books', 'work'],
      source: { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' },
    };
    const signIn = () => {
      mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
      mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    };
    const patches = () => apiFetch.mock.calls.filter(([, options]) => options?.method === 'PATCH');

    const openEditorAndRemove = async (name) => {
      fireEvent.click(await screen.findByLabelText(/Edit topics/i));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'SAVE' }));
    };

    const answerPatch = (entry) =>
      apiFetch.mockImplementation((path, options = {}) =>
        Promise.resolve({
          ok: true,
          json: async () => (options.method === 'PATCH' ? { entry } : { entries: [bookEntry] }),
        }),
      );

    test('asks first, naming the Source, and sends nothing until confirmed', async () => {
      answerPatch({ ...bookEntry, topics: ['work'], source: null });
      signIn();
      renderHistory();

      await openEditorAndRemove('Books');

      const confirm = await screen.findByText(/Removing Books also deletes/);
      expect(confirm.textContent).toContain('Meditations · Marcus Aurelius');
      expect(patches()).toHaveLength(0);
    });

    test('Cancel changes nothing', async () => {
      answerPatch({ ...bookEntry, topics: ['work'], source: null });
      signIn();
      renderHistory();

      await openEditorAndRemove('Books');
      const confirm = (await screen.findByText(/Removing Books also deletes/)).closest('[role="dialog"]');
      fireEvent.click(within(confirm).getByRole('button', { name: 'CANCEL' }));

      expect(screen.queryByText(/Removing Books also deletes/)).toBeNull();
      expect(patches()).toHaveLength(0);
      expect(titlePage().textContent).toContain('Meditations');
    });

    test('Confirm saves the topics and the title page disappears', async () => {
      answerPatch({ ...bookEntry, topics: ['work'], source: null });
      signIn();
      renderHistory();

      await openEditorAndRemove('Books');
      await screen.findByText(/Removing Books also deletes/);
      fireEvent.click(screen.getByRole('button', { name: 'REMOVE' }));

      await waitFor(() => expect(titlePage()).toBeNull());
      expect(patches()).toEqual([
        ['/auth/me/journal-entries/e1', { method: 'PATCH', body: { topics: ['work'] } }],
      ]);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    test('swapping Books for Podcasts asks too', async () => {
      answerPatch({ ...bookEntry, topics: ['podcasts', 'work'], source: null });
      signIn();
      renderHistory();

      await openEditorAndRemove('Podcasts');

      await screen.findByText(/Removing Books also deletes/);
      expect(patches()).toHaveLength(0);
    });

    test('changing other topics saves straight away and keeps the Source', async () => {
      answerPatch({ ...bookEntry, topics: ['books', 'work', 'wisdom'] });
      signIn();
      renderHistory();

      await openEditorAndRemove('Wisdom');

      await waitFor(() => expect(patches()).toHaveLength(1));
      expect(screen.queryByText(/also deletes/)).toBeNull();
      expect(titlePage().textContent).toContain('Meditations');
    });

    test('an entry with no Source saves without asking when Books is removed', async () => {
      const plain = { ...bookEntry, source: null };
      apiFetch.mockImplementation((path, options = {}) =>
        Promise.resolve({
          ok: true,
          json: async () =>
            options.method === 'PATCH' ? { entry: { ...plain, topics: ['work'] } } : { entries: [plain] },
        }),
      );
      signIn();
      renderHistory();

      await openEditorAndRemove('Books');

      await waitFor(() => expect(patches()).toHaveLength(1));
      expect(screen.queryByText(/also deletes/)).toBeNull();
    });

    test('the confirmation is in Spanish', async () => {
      answerPatch({ ...bookEntry, topics: ['work'], source: null });
      signIn();
      renderHistory('es');

      fireEvent.click(await screen.findByLabelText(/Editar temas/i));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Libros' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'GUARDAR' }));

      expect((await screen.findByText(/Quitar Libros también elimina/)).textContent).toContain(
        'Meditations · Marcus Aurelius',
      );
    });
  });
});
