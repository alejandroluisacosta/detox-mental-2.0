import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import { JOURNAL_TOPIC_IDS } from '../../data/journalTopics.js';
import { emitToast } from '../../lib/toastBus.js';
import { JOURNAL_ONBOARDING_SEEN_KEY } from '../../Components/JournalOnboarding/JournalOnboarding.jsx';
import { apiFetch } from '../../api/client.js';
import { FIRST_REFLECTION_STORAGE_KEY } from '../../utils/firstReflection.js';
import Journal from './Journal.jsx';

const mockUseAuth = vi.fn();
const mockUseDemoMode = vi.fn();
const mockUseJournalTopics = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, ...props }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
}));

vi.mock(
  '../../Components/JournalSummaryLoadingScreen/JournalSummaryLoadingScreen.jsx',
  async () => {
    const { useEffect } = await import('react');
    return {
      default: function MockLoadingScreen({ ready, onDone }) {
        useEffect(() => {
          if (ready) onDone?.();
        }, [onDone, ready]);
        return <div>preparing-reflection</div>;
      },
    };
  },
);

vi.mock('../../Context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../Context/DemoModeContext.jsx', () => ({
  useDemoMode: () => mockUseDemoMode(),
}));

vi.mock('../../Context/JournalTopicsContext.jsx', () => ({
  useJournalTopics: () => mockUseJournalTopics(),
}));

vi.mock('../../Components/Navigation/Navigation.jsx', () => ({
  default: () => null,
}));

vi.mock('../../Components/CloseIcon/CloseIcon.jsx', () => ({
  default: () => null,
}));

vi.mock('../../Components/JournalTopicNameModal/JournalTopicNameModal.jsx', () => ({
  default: ({ title, initialName }) => (
    <div role="dialog" aria-label={title}>
      <span>{initialName}</span>
    </div>
  ),
}));

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));
vi.mock('../../lib/toastBus.js', () => ({ emitToast: vi.fn() }));

const defaultTopicsValue = {
  customTopics: [],
  allTopics: JOURNAL_TOPIC_IDS,
  status: 'ready',
  createTopic: vi.fn(),
  renameTopic: vi.fn(),
};

const renderJournal = (locale = 'en', { onboardingSeen = true } = {}) => {
  writeStoredLocale(locale);
  if (onboardingSeen) window.localStorage.setItem(JOURNAL_ONBOARDING_SEEN_KEY, 'true');
  return render(
    <LocaleProvider>
      <Journal />
    </LocaleProvider>,
  );
};

const mockScrollMetrics = (el, { scrollLeft, clientWidth, scrollWidth }) => {
  Object.defineProperty(el, 'scrollLeft', {
    configurable: true,
    get: () => scrollLeft,
  });
  Object.defineProperty(el, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  });
  Object.defineProperty(el, 'scrollWidth', {
    configurable: true,
    get: () => scrollWidth,
  });
};

describe('Journal handwriting capture gating', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
  });

  afterEach(() => {
    cleanup();
  });

  test('hides the scan control for guests', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal();
    expect(screen.queryByRole('button', { name: 'Scan handwriting' })).toBeNull();
  });

  test('shows one scan control for signed-in users', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal();
    const scanButton = screen.getByRole('button', { name: 'Scan handwriting' });
    expect(scanButton.querySelector('.journal-page__scan-label')?.textContent).toBe(
      'SCAN HANDWRITING',
    );
    expect(scanButton.querySelector('.journal-page__scan-icon')).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Open camera' })).toBeNull();
  });

  test('opens a compact chooser above the scan button', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal();
    const scanButton = screen.getByRole('button', { name: 'Scan handwriting' });
    fireEvent.click(scanButton);
    expect(document.querySelector('.modal-overlay')).toBeNull();
    const trigger = document.querySelector('.journal-page__scan-trigger');
    expect(trigger?.querySelector('[role="menu"]')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Open camera' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Choose from photo library' })).toBeTruthy();
    expect(scanButton.getAttribute('aria-expanded')).toBe('true');
  });

  test('uses camera capture on the camera input only', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal();
    const cameraInput = document.getElementById('journal-image-camera-input');
    const libraryInput = document.getElementById('journal-image-library-input');
    expect(cameraInput?.getAttribute('capture')).toBe('environment');
    expect(libraryInput?.hasAttribute('capture')).toBe(false);
  });

  test('hides the scan control while auth is still loading', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'loading' });
    renderJournal();
    expect(screen.queryByRole('button', { name: 'Scan handwriting' })).toBeNull();
  });

  test('shows the Spanish scan label and localized chooser menu', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal('es');
    const scanButton = screen.getByRole('button', { name: 'Escanear escritura a mano' });
    expect(screen.getByText('ESCANEAR ESCRITURA')).toBeTruthy();
    expect(scanButton.querySelector('.journal-page__scan-icon')).toBeTruthy();
    fireEvent.click(scanButton);
    expect(screen.getByRole('menu', { name: 'Añadir imagen de escritura' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Abrir cámara' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Elegir de la galería' })).toBeTruthy();
  });

  test('renders history as an accent icon link', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal();
    const link = screen.getByRole('link', { name: 'View history' });
    expect(link.getAttribute('href')).toBe('/journal/history');
    expect(screen.queryByText('View history')).toBeNull();
    expect(screen.getByText('History')).toBeTruthy();
    expect(link.querySelector('.journal-page__history-icon')).toBeTruthy();
  });

  test('shows the Spanish history label next to the icon', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal('es');
    const link = screen.getByRole('link', { name: 'Ver historial' });
    expect(link.getAttribute('href')).toBe('/journal/history');
    expect(screen.getByText('Historial')).toBeTruthy();
  });

  test('shows localized topic labels while keeping topic slugs selected', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal();
    expect(screen.getByRole('button', { name: 'Work' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Work' }));
    expect(screen.getByRole('button', { name: 'Work' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});

describe('Journal custom topics', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  test('hides the add-topic button for guests', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal();
    expect(screen.queryByRole('button', { name: 'Add topic' })).toBeNull();
  });

  test('opens the create modal from the add-topic button', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal();

    fireEvent.click(screen.getByRole('button', { name: 'Add topic' }));

    expect(screen.getByRole('dialog', { name: 'New topic' })).toBeTruthy();
  });

  test('shows the add-topic button for signed-in users when demo mode is on', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: true, toggleDemoMode: vi.fn() });
    renderJournal();

    fireEvent.click(screen.getByRole('button', { name: 'Add topic' }));

    expect(screen.getByRole('dialog', { name: 'New topic' })).toBeTruthy();
  });

  test('opens rename with the current name after a long-press on a custom chip', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockUseJournalTopics.mockReturnValue({
      ...defaultTopicsValue,
      customTopics: [{ id: 't1', name: 'Family' }],
      allTopics: [...JOURNAL_TOPIC_IDS, 'Family'],
    });
    renderJournal();

    act(() => {
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Family' }));
      vi.advanceTimersByTime(500);
    });

    const dialog = screen.getByRole('dialog', { name: 'Rename topic' });
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Family');
  });

  test('toasts instead of renaming a built-in topic on long-press', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    renderJournal();

    act(() => {
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Work' }));
      vi.advanceTimersByTime(500);
    });

    expect(emitToast).toHaveBeenCalledWith('Built-in topics cannot be renamed.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Journal topic edge fade', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
  });

  afterEach(() => {
    cleanup();
  });

  test('toggles fade classes from scroll overflow', () => {
    renderJournal();
    const topics = screen.getByRole('group', { name: 'Journal topics' });

    mockScrollMetrics(topics, {
      scrollLeft: 0,
      clientWidth: 320,
      scrollWidth: 480,
    });
    fireEvent.scroll(topics);
    expect(topics.className).toContain('journal-page__topics--fade-right');
    expect(topics.className).not.toContain('journal-page__topics--fade-left');

    mockScrollMetrics(topics, {
      scrollLeft: 80,
      clientWidth: 320,
      scrollWidth: 480,
    });
    fireEvent.scroll(topics);
    expect(topics.className).toContain('journal-page__topics--fade-left');
    expect(topics.className).toContain('journal-page__topics--fade-right');

    mockScrollMetrics(topics, {
      scrollLeft: 160,
      clientWidth: 320,
      scrollWidth: 480,
    });
    fireEvent.scroll(topics);
    expect(topics.className).toContain('journal-page__topics--fade-left');
    expect(topics.className).not.toContain('journal-page__topics--fade-right');
  });
});

describe('Journal onboarding slideshow', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const introDialog = () => screen.queryByRole('dialog', { name: 'Journal introduction' });

  const renderFirstVisit = () => {
    const view = renderJournal('en', { onboardingSeen: false });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    return view;
  };

  test('opens half a second after the first visit, once the page is visible', () => {
    renderJournal('en', { onboardingSeen: false });
    expect(screen.getByRole('heading', { name: "What's on your mind?" })).toBeTruthy();
    expect(introDialog()).toBeNull();

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(introDialog()).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(introDialog()).toBeTruthy();
  });

  test('does not open later if the visitor leaves before the delay ends', () => {
    const view = renderJournal('en', { onboardingSeen: false });
    view.unmount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(introDialog()).toBeNull();
  });

  test('stays closed on later visits once skipped', () => {
    const first = renderFirstVisit();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(introDialog()).toBeNull();
    first.unmount();

    renderFirstVisit();
    expect(introDialog()).toBeNull();
  });

  test('stays closed on later visits once finished', () => {
    const first = renderFirstVisit();
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }));
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Start writing' }));
    first.unmount();

    renderFirstVisit();
    expect(introDialog()).toBeNull();
  });

  test('the help button reopens the slideshow immediately from the first slide', () => {
    renderJournal();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(introDialog()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'How the journal works' }));
    expect(introDialog()).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Tales' })).toBeTruthy();
  });
});

describe('Journal first reflection for guests', () => {
  const ENTRY = 'I keep postponing the conversation with my manager. '.repeat(5);
  const REFLECTION = {
    summaryText: 'You name the avoidance yourself.',
    mainTopics: ['work'],
    bestQuote: 'I keep postponing the conversation',
    socraticText: 'What would it cost to have it this week?',
    machiavelliText: 'Delay protects comfort, not the goal.',
  };

  const openGuestModal = (text) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Journal text' }), {
      target: { value: text },
    });
    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));
  };

  beforeEach(() => {
    window.localStorage.clear();
    mockNavigate.mockReset();
    apiFetch.mockReset();
    emitToast.mockReset();
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
  });

  afterEach(() => {
    cleanup();
  });

  test('a short entry cannot request a reflection and sends nothing', () => {
    renderJournal();
    openGuestModal('Too short to reflect on.');

    const button = screen.getByRole('button', { name: 'GET A FIRST REFLECTION' });
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/at least 200 characters/)).toBeTruthy();
    fireEvent.click(button);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('discloses that the text goes to an AI provider before it is sent', () => {
    renderJournal();
    openGuestModal(ENTRY);

    expect(
      screen.getByText(/sent to an AI provider to write the reflection and isn.t stored by us/),
    ).toBeTruthy();
  });

  test('sends the entry, keeps only the reflection in the browser and opens the preview', async () => {
    apiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ reflection: REFLECTION }),
    });
    renderJournal();
    openGuestModal(ENTRY);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'GET A FIRST REFLECTION' }));
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/journal/first-reflection',
      expect.objectContaining({ method: 'POST', body: { content: ENTRY.trim() } }),
    );
    const stored = JSON.parse(window.localStorage.getItem(FIRST_REFLECTION_STORAGE_KEY));
    expect(stored.reflection).toEqual(REFLECTION);
    expect(JSON.stringify(stored).includes('postponing the conversation with my manager.')).toBe(false);
    expect(mockNavigate).toHaveBeenCalledWith('/journal/first-reflection');
  });

  test('when the daily limit is reached, shows why and keeps the text', async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        code: 'first_reflection_rate_limited',
        message: "Today's free reflections are used up.",
      }),
    });
    renderJournal();
    openGuestModal(ENTRY);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'GET A FIRST REFLECTION' }));
    });

    expect(emitToast).toHaveBeenCalledWith("Today's free reflections are used up.");
    expect(screen.getByRole('textbox', { name: 'Journal text' }).value).toBe(ENTRY);
    expect(window.localStorage.getItem(FIRST_REFLECTION_STORAGE_KEY)).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Journal "on this day" memory chip', () => {
  const MEMORY_PATH = '/auth/me/journal-memory';
  const yearMemory = {
    today: '2026-11-19',
    memory: {
      horizon: '1y',
      date: '2025-11-19',
      entries: [
        { id: 'a', content: 'A year ago I wrote this', topics: [], createdAt: '2025-11-19T08:47:00.000Z' },
      ],
    },
  };

  const respondWith = (memoryResponse) => {
    apiFetch.mockImplementation((path) => {
      if (path.startsWith(MEMORY_PATH)) return memoryResponse();
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
  };

  const okJson = (body) => () => Promise.resolve({ ok: true, json: async () => body });

  const memoryRequests = () =>
    apiFetch.mock.calls.map(([path]) => path).filter((path) => path.startsWith(MEMORY_PATH));

  const chip = (name = /one year ago today/i) => screen.findByRole('button', { name });
  const unseenDot = (button) => button.querySelector('.journal-memory-chip__dot');

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    apiFetch.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    window.history.replaceState(null, '', '/journal');
  });

  afterEach(() => {
    cleanup();
  });

  test('a one-year anniversary shows a 1 Y chip that opens the entry', async () => {
    respondWith(okJson(yearMemory));
    renderJournal();

    const button = await chip();
    expect(button).toHaveTextContent('1 Y');
    expect(memoryRequests()).toEqual([MEMORY_PATH]);

    fireEvent.click(button);
    const dialog = screen.getByRole('dialog', { name: 'Wednesday, November 19, 2025' });
    expect(dialog).toHaveTextContent('A year ago I wrote this');
  });

  test('a one-month anniversary shows a 1 M chip', async () => {
    respondWith(
      okJson({ ...yearMemory, memory: { ...yearMemory.memory, horizon: '1m', date: '2026-10-19' } }),
    );
    renderJournal();
    expect(await chip(/one month ago today/i)).toHaveTextContent('1 M');
  });

  test('Spanish UI labels the yearly chip 1 A', async () => {
    respondWith(okJson(yearMemory));
    renderJournal('es');
    expect(await chip(/hace un año/i)).toHaveTextContent('1 A');
  });

  test('opening the memory turns the chip quiet, and it stays quiet on reload that day', async () => {
    respondWith(okJson(yearMemory));
    renderJournal();
    const button = await chip();
    expect(unseenDot(button)).not.toBeNull();

    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(unseenDot(await chip())).toBeNull();
    expect(document.activeElement).toBe(await chip());

    cleanup();
    respondWith(okJson(yearMemory));
    renderJournal();
    expect(unseenDot(await chip())).toBeNull();
  });

  test('a memory seen on an earlier day starts fresh again', async () => {
    window.localStorage.setItem('journalMemorySeenDate', '2026-11-18');
    respondWith(okJson(yearMemory));
    renderJournal();
    expect(unseenDot(await chip())).not.toBeNull();
  });

  test.each([
    ['no memory today', okJson({ today: '2026-11-19', memory: null })],
    ['a server error', () => Promise.resolve({ ok: false, json: async () => ({ message: 'boom' }) })],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s shows no chip, no toast, and leaves the composer usable', async (_label, response) => {
    respondWith(response);
    renderJournal();
    await act(async () => {});

    expect(memoryRequests()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /ago today/i })).toBeNull();
    expect(emitToast).not.toHaveBeenCalled();
    const textarea = screen.getByRole('textbox', { name: 'Journal text' });
    fireEvent.change(textarea, { target: { value: 'still writing' } });
    expect(screen.getByRole('button', { name: 'COMPLETE' })).toBeEnabled();
  });

  test('guests never request a memory and never see the chip', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    respondWith(okJson(yearMemory));
    renderJournal();
    await act(async () => {});

    expect(memoryRequests()).toEqual([]);
    expect(screen.queryByRole('button', { name: /ago today/i })).toBeNull();
  });

  test('in dev builds the page ?date override is forwarded to the endpoint', async () => {
    window.history.replaceState(null, '', '/journal?date=2027-11-19');
    respondWith(okJson(yearMemory));
    renderJournal();
    await chip();
    expect(memoryRequests()).toEqual([`${MEMORY_PATH}?date=2027-11-19`]);
  });
});

describe('Journal writing ideas', () => {
  const IDEAS_PATH = '/auth/me/writing-ideas';
  const ENTRIES_PATH = '/auth/me/journal-entries';
  const SAVED_IDEA = {
    id: 'idea-1',
    content: 'The talk with Marta about moving',
    createdAt: '2026-12-17T09:00:00.000Z',
    updatedAt: '2026-12-17T09:00:00.000Z',
  };

  const json = (status, body) =>
    Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });

  /** Routes the stubbed fetch: ideas endpoints by method, anything else answers {}. */
  const stubApi = ({
    list = () => json(200, { ideas: [] }),
    create,
    remove,
    restore,
    saveEntry = () => json(201, { entry: { id: 'entry-1' } }),
    update = (path, body) =>
      json(200, { idea: { id: path.split('/').at(-1), content: body.content } }),
  } = {}) => {
    apiFetch.mockImplementation((path, options = {}) => {
      const method = options.method ?? 'GET';
      if (path === ENTRIES_PATH && method === 'POST') return saveEntry(options.body);
      if (path === IDEAS_PATH && method === 'GET') return list();
      if (path === IDEAS_PATH && method === 'POST') return create(options.body);
      if (path.startsWith(`${IDEAS_PATH}/`) && method === 'DELETE') return remove(path);
      if (path.endsWith('/restore') && method === 'POST') return restore(path, options.body);
      if (path.startsWith(`${IDEAS_PATH}/`) && method === 'PATCH') return update(path, options.body);
      return json(200, {});
    });
  };

  const ideaRequests = () =>
    apiFetch.mock.calls
      .filter(([path]) => path.startsWith(IDEAS_PATH))
      .map(([path, options = {}]) => ({ method: options.method ?? 'GET', path, body: options.body }));

  // The composer has a single textbox; its name depends on the locale.
  const textbox = () => screen.getByRole('textbox');
  const type = (value) => fireEvent.change(textbox(), { target: { value } });
  const bulb = (name = 'Save as a writing idea') => screen.getByRole('button', { name });
  const lastToast = () => emitToast.mock.calls.at(-1);

  const renderSignedIn = async (locale = 'en') => {
    renderJournal(locale);
    await act(async () => {});
  };

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    apiFetch.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseJournalTopics.mockReturnValue(defaultTopicsValue);
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    // jsdom has no scrollTo; the ideas sheet's body scroll lock calls it on close.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
  });

  afterEach(() => {
    cleanup();
  });

  test('visitors see no bulb and their ideas are never requested', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    stubApi();
    renderJournal();
    await act(async () => {});
    type('a thought for later');

    expect(screen.queryByRole('button', { name: /writing idea/i })).toBeNull();
    expect(ideaRequests()).toEqual([]);
  });

  test("a signed-in user's ideas are loaded once", async () => {
    stubApi();
    await renderSignedIn();
    expect(ideaRequests()).toEqual([{ method: 'GET', path: IDEAS_PATH, body: undefined }]);
  });

  test('the bulb is faded and inert when the field is empty or over 280 characters', async () => {
    stubApi({ create: () => json(201, { idea: SAVED_IDEA }) });
    await renderSignedIn();

    expect(bulb()).toBeDisabled();
    type('   ');
    expect(bulb()).toBeDisabled();
    type('x'.repeat(280));
    expect(bulb()).toBeEnabled();
    type('x'.repeat(281));
    expect(bulb()).toBeDisabled();

    fireEvent.click(bulb());
    expect(ideaRequests().filter((r) => r.method === 'POST')).toEqual([]);
  });

  test('the counter appears within 40 characters of the limit', async () => {
    stubApi();
    await renderSignedIn();

    type('x'.repeat(239));
    expect(screen.queryByText(/for an idea/)).toBeNull();
    type('x'.repeat(240));
    expect(screen.getByText('240 / 280 for an idea')).toBeTruthy();
    type('x'.repeat(300));
    expect(screen.getByText('300 / 280 for an idea')).toBeTruthy();
    type('short again');
    expect(screen.queryByText(/for an idea/)).toBeNull();
  });

  test('Spanish shows the Spanish label and counter', async () => {
    stubApi();
    await renderSignedIn('es');
    expect(bulb('Guardar como idea para escribir')).toBeTruthy();
    type('x'.repeat(250));
    expect(screen.getByText('250 / 280 para una idea')).toBeTruthy();
  });

  test('saving sends the trimmed text, clears the field and offers Undo, which brings the text back', async () => {
    stubApi({
      create: () => json(201, { idea: SAVED_IDEA }),
      remove: () => json(200, { idea: SAVED_IDEA }),
    });
    await renderSignedIn();
    type('  The talk with Marta about moving\n');

    await act(async () => {
      fireEvent.click(bulb());
    });

    expect(ideaRequests().at(-1)).toEqual({
      method: 'POST',
      path: IDEAS_PATH,
      body: { content: 'The talk with Marta about moving' },
    });
    expect(textbox().value).toBe('');
    // The saved idea is now waiting in the list.
    expect(bulb('See writing ideas (1)')).toBeEnabled();

    const [message, options] = lastToast();
    expect(message).toBe('Idea saved');
    expect(options.action.label).toBe('Undo');
    expect(options.durationMs).toBe(5000);

    await act(async () => {
      options.action.onAction();
    });

    expect(ideaRequests().at(-1)).toEqual({
      method: 'DELETE',
      path: `${IDEAS_PATH}/idea-1`,
      body: undefined,
    });
    expect(textbox().value).toBe('  The talk with Marta about moving\n');
  });

  test('Undo keeps anything typed since saving', async () => {
    stubApi({
      create: () => json(201, { idea: SAVED_IDEA }),
      remove: () => json(200, { idea: SAVED_IDEA }),
    });
    await renderSignedIn();
    type('first thought');
    await act(async () => {
      fireEvent.click(bulb());
    });
    type('second thought');

    await act(async () => {
      lastToast()[1].action.onAction();
    });

    expect(textbox().value).toContain('first thought');
    expect(textbox().value).toContain('second thought');
  });

  test('when Undo cannot delete the idea, the field is left alone and the failure is shown', async () => {
    stubApi({
      create: () => json(201, { idea: SAVED_IDEA }),
      remove: () => json(500, { message: 'Could not delete the idea.' }),
    });
    await renderSignedIn();
    type('a thought');
    await act(async () => {
      fireEvent.click(bulb());
    });
    const undo = lastToast()[1].action.onAction;

    await act(async () => {
      undo();
    });

    expect(textbox().value).toBe('');
    expect(lastToast()[0]).toBe('Could not delete the idea.');
  });

  test('text typed while the idea is being saved is not wiped', async () => {
    let respond;
    stubApi({
      create: () =>
        new Promise((resolve) => {
          respond = () => resolve({ ok: true, status: 201, json: async () => ({ idea: SAVED_IDEA }) });
        }),
    });
    await renderSignedIn();
    type('first thought');
    fireEvent.click(bulb());
    type('first thought, and more');

    await act(async () => {
      respond();
    });

    expect(textbox().value).toBe('first thought, and more');
  });

  test('at the cap the server message is shown and the text stays in the field', async () => {
    const capMessage = 'Tienes 20 ideas. Escribe o borra alguna para guardar más.';
    stubApi({ create: () => json(400, { code: 'writing_ideas_full', message: capMessage }) });
    await renderSignedIn('es');
    type('una idea más');

    await act(async () => {
      fireEvent.click(bulb('Guardar como idea para escribir'));
    });

    expect(lastToast()).toEqual([capMessage]);
    expect(textbox().value).toBe('una idea más');
  });

  test('a network failure keeps the text and says the idea was not saved', async () => {
    stubApi({ create: () => Promise.reject(new TypeError('Failed to fetch')) });
    await renderSignedIn();
    type('a thought');

    await act(async () => {
      fireEvent.click(bulb());
    });

    expect(lastToast()).toEqual(['Could not save the idea.']);
    expect(textbox().value).toBe('a thought');
  });

  test('a failed load of ideas stays silent and saving still works', async () => {
    stubApi({
      list: () => Promise.reject(new TypeError('Failed to fetch')),
      create: () => json(201, { idea: SAVED_IDEA }),
    });
    await renderSignedIn();
    expect(emitToast).not.toHaveBeenCalled();

    type('a thought');
    await act(async () => {
      fireEvent.click(bulb());
    });
    expect(lastToast()[0]).toBe('Idea saved');
  });

  describe('opening a saved idea', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const daysAgo = (days) => new Date(Date.now() - days * DAY_MS - 60 * 1000).toISOString();
    const IDEAS = [
      { id: 'idea-new', content: 'The talk with Marta', createdAt: daysAgo(0), updatedAt: daysAgo(0) },
      { id: 'idea-old', content: 'Seneca on time', createdAt: daysAgo(15), updatedAt: daysAgo(15) },
    ];
    const listIdeas = (ideas = IDEAS) => () => json(200, { ideas });

    const entryRequests = () =>
      apiFetch.mock.calls
        .filter(([path, options = {}]) => path === ENTRIES_PATH && options.method === 'POST')
        .map(([, options]) => options.body);

    const sheet = () => screen.queryByRole('dialog', { name: 'Writing ideas' });
    const complete = () => screen.getByRole('button', { name: /complete/i });

    const openSheet = async () => {
      fireEvent.click(bulb('See writing ideas (2)'));
      await act(async () => {});
    };

    const openIdea = async (content) => {
      await openSheet();
      fireEvent.click(within(sheet()).getByRole('button', { name: new RegExp(content) }));
      await act(async () => {});
    };

    test('with an empty field and saved ideas, the bulb offers the list; typing switches it to save', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();

      expect(bulb('See writing ideas (2)')).toBeEnabled();
      type('something');
      expect(bulb('Save as a writing idea')).toBeEnabled();
      type('');
      expect(bulb('See writing ideas (2)')).toBeEnabled();
    });

    test('Spanish labels the list bulb and the sheet in Spanish', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn('es');

      fireEvent.click(bulb('Ver ideas para escribir (2)'));
      const dialog = screen.getByRole('dialog', { name: 'Ideas para escribir' });
      expect(within(dialog).getByText('Toca una idea para empezar a escribir')).toBeTruthy();
      expect(within(dialog).getByText('ahora')).toBeTruthy();
      expect(within(dialog).getByText('hace 2 semanas')).toBeTruthy();
    });

    test('the sheet lists the ideas in the order the server sent (newest first) with relative times', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();
      await openSheet();

      const rows = within(sheet()).getAllByRole('listitem');
      expect(rows.map((row) => row.textContent)).toEqual([
        'The talk with Martanow',
        'Seneca on time2 weeks ago',
      ]);
      expect(within(sheet()).getByText('Tap an idea to start writing')).toBeTruthy();
    });

    test('closing the sheet puts focus back on the bulb', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();
      await openSheet();

      fireEvent.keyDown(document, { key: 'Escape' });

      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(bulb('See writing ideas (2)'));
    });

    test('tapping an idea closes the sheet and fills the field with its text and a new line, caret at the end', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();

      await openIdea('Seneca on time');

      expect(sheet()).toBeNull();
      expect(textbox().value).toBe('Seneca on time\n');
      expect(document.activeElement).toBe(textbox());
      expect(textbox().selectionStart).toBe('Seneca on time\n'.length);
      expect(textbox().selectionEnd).toBe('Seneca on time\n'.length);
    });

    test('COMPLETAR sends the opened idea id and the idea leaves the list', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();
      await openIdea('Seneca on time');
      type('Seneca on time\nIt is all borrowed.');

      await act(async () => {
        fireEvent.click(complete());
      });

      expect(entryRequests()).toEqual([
        { content: 'Seneca on time\nIt is all borrowed.', topics: [], writingIdeaId: 'idea-old' },
      ]);
      expect(bulb('See writing ideas (1)')).toBeEnabled();
    });

    test('writing up the last idea fades the bulb', async () => {
      stubApi({ list: listIdeas([IDEAS[0]]) });
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (1)'));
      fireEvent.click(within(sheet()).getByRole('button', { name: /The talk with Marta/ }));
      await act(async () => {});

      await act(async () => {
        fireEvent.click(complete());
      });

      expect(entryRequests()[0].writingIdeaId).toBe('idea-new');
      expect(screen.queryByRole('button', { name: /See writing ideas/ })).toBeNull();
      expect(bulb()).toBeDisabled();
    });

    test('emptying the field releases the opened idea', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();
      await openIdea('Seneca on time');
      type('');
      type('A different entry');

      await act(async () => {
        fireEvent.click(complete());
      });

      expect(entryRequests()).toEqual([{ content: 'A different entry', topics: [] }]);
      expect(bulb('See writing ideas (2)')).toBeEnabled();
    });

    test('a failed save keeps the idea opened and listed', async () => {
      let fail = true;
      stubApi({
        list: listIdeas(),
        saveEntry: () => (fail ? json(500, { message: 'Could not save.' }) : json(201, { entry: {} })),
      });
      await renderSignedIn();
      await openIdea('Seneca on time');

      await act(async () => {
        fireEvent.click(complete());
      });
      expect(textbox().value).toBe('Seneca on time\n');

      fail = false;
      await act(async () => {
        fireEvent.click(complete());
      });
      expect(entryRequests().map((body) => body.writingIdeaId)).toEqual(['idea-old', 'idea-old']);
    });

    test('leaving the composer without saving sends nothing that touches the idea', async () => {
      stubApi({ list: listIdeas() });
      const { unmount } = renderJournal();
      await act(async () => {});
      await openIdea('Seneca on time');
      unmount();

      expect(ideaRequests()).toEqual([{ method: 'GET', path: IDEAS_PATH, body: undefined }]);
      expect(entryRequests()).toEqual([]);
    });

    describe('rewording an opened idea', () => {
      const writes = () => ideaRequests().filter((request) => request.method !== 'GET');
      const updateBulb = () => bulb('Update writing idea');

      const rewordSeneca = async () => {
        await openIdea('Seneca on time');
        type('Seneca on time, and what we waste\n');
        await act(async () => {
          fireEvent.click(updateBulb());
        });
      };

      test('the bulb updates the opened idea with a PATCH, clears the field and offers Undo', async () => {
        stubApi({ list: listIdeas() });
        await renderSignedIn();

        await rewordSeneca();

        expect(writes()).toEqual([
          {
            method: 'PATCH',
            path: `${IDEAS_PATH}/idea-old`,
            body: { content: 'Seneca on time, and what we waste' },
          },
        ]);
        expect(textbox().value).toBe('');
        expect(lastToast()[0]).toBe('Idea updated');
        expect(lastToast()[1].action.label).toBe('Undo');

        await openSheet();
        expect(within(sheet()).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
          'The talk with Martanow',
          'Seneca on time, and what we waste2 weeks ago',
        ]);
      });

      test('Spanish says "Idea actualizada" with Deshacer', async () => {
        stubApi({ list: listIdeas() });
        await renderSignedIn('es');
        fireEvent.click(bulb('Ver ideas para escribir (2)'));
        fireEvent.click(
          within(screen.getByRole('dialog', { name: 'Ideas para escribir' })).getByRole('button', {
            name: /Seneca on time/,
          }),
        );
        await act(async () => {});
        type('Seneca on time, reworded');

        await act(async () => {
          fireEvent.click(bulb('Actualizar idea para escribir'));
        });

        expect(lastToast()[0]).toBe('Idea actualizada');
        expect(lastToast()[1].action.label).toBe('Deshacer');
      });

      test('Undo restores the old wording, puts the edited text back and keeps the idea opened', async () => {
        stubApi({ list: listIdeas() });
        await renderSignedIn();
        await rewordSeneca();

        await act(async () => {
          await lastToast()[1].action.onAction();
        });

        expect(writes().at(-1)).toEqual({
          method: 'PATCH',
          path: `${IDEAS_PATH}/idea-old`,
          body: { content: 'Seneca on time' },
        });
        expect(textbox().value).toBe('Seneca on time, and what we waste\n');
        expect(document.activeElement).toBe(textbox());

        // Still opened: the bulb updates the same idea and COMPLETAR writes it up.
        expect(updateBulb()).toBeEnabled();
        await act(async () => {
          fireEvent.click(complete());
        });
        expect(entryRequests().at(-1).writingIdeaId).toBe('idea-old');
      });

      test('Undo puts the old wording back in the list', async () => {
        stubApi({ list: listIdeas() });
        await renderSignedIn();
        await rewordSeneca();
        await act(async () => {
          await lastToast()[1].action.onAction();
        });
        type('');

        await openSheet();
        expect(within(sheet()).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
          'The talk with Martanow',
          'Seneca on time2 weeks ago',
        ]);
      });

      test('after an update the idea is released, so the next save creates a new idea', async () => {
        stubApi({ list: listIdeas(), create: () => json(201, { idea: SAVED_IDEA }) });
        await renderSignedIn();
        await rewordSeneca();

        type('A brand new thought');
        await act(async () => {
          fireEvent.click(bulb('Save as a writing idea'));
        });

        expect(writes().map((request) => request.method)).toEqual(['PATCH', 'POST']);
      });

      test('emptying the field releases the opened idea, so the next save is a POST', async () => {
        stubApi({ list: listIdeas(), create: () => json(201, { idea: SAVED_IDEA }) });
        await renderSignedIn();
        await openIdea('Seneca on time');
        expect(updateBulb()).toBeEnabled();

        type('');
        type('A brand new thought');
        await act(async () => {
          fireEvent.click(bulb('Save as a writing idea'));
        });

        expect(writes()).toEqual([
          { method: 'POST', path: IDEAS_PATH, body: { content: 'A brand new thought' } },
        ]);
      });

      test('Undo is offered even when the opened idea has dropped out of the loaded list', async () => {
        let lists = 0;
        stubApi({
          // The first load lists the ideas; a reload answers something odd, which empties the list.
          list: () => (lists++ === 0 ? listIdeas()() : json(200, {})),
        });
        const { rerender } = renderJournal();
        await act(async () => {});
        await openIdea('Seneca on time');

        mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'loading' });
        rerender(<LocaleProvider><Journal /></LocaleProvider>);
        mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
        rerender(<LocaleProvider><Journal /></LocaleProvider>);
        await act(async () => {});
        expect(lists).toBe(2);

        type('Seneca on time, and what we waste\n');
        await act(async () => {
          fireEvent.click(updateBulb());
        });
        expect(lastToast()[1].action.label).toBe('Undo');
        await act(async () => {
          await lastToast()[1].action.onAction();
        });

        expect(writes().at(-1)).toEqual({
          method: 'PATCH',
          path: `${IDEAS_PATH}/idea-old`,
          body: { content: 'Seneca on time' },
        });
      });

      test('a failed update keeps the text and the idea opened', async () => {
        stubApi({
          list: listIdeas(),
          update: () => json(500, { message: 'Could not update the idea.' }),
        });
        await renderSignedIn();
        await rewordSeneca();

        expect(lastToast()[0]).toBe('Could not update the idea.');
        expect(textbox().value).toBe('Seneca on time, and what we waste\n');
        expect(updateBulb()).toBeEnabled();
      });
    });
  });

  describe('deleting an idea from the sheet', () => {
    const IDEAS = [
      { id: 'idea-3', content: 'Newest idea', createdAt: '2026-12-17T09:00:00.000Z', updatedAt: '2026-12-17T09:00:00.000Z' },
      { id: 'idea-2', content: 'Middle idea', createdAt: '2026-12-10T09:00:00.000Z', updatedAt: '2026-12-11T09:00:00.000Z' },
      { id: 'idea-1', content: 'Oldest idea', createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z' },
    ];

    const sheet = () => screen.queryByRole('dialog', { name: /writing ideas|ideas para escribir/i });
    const rowTexts = () =>
      within(sheet())
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.writing-ideas-sheet__text').textContent);
    const binFor = (content, name = 'Delete idea') => {
      const row = within(sheet())
        .getAllByRole('listitem')
        .find((item) => item.textContent.includes(content));
      return within(row).getByRole('button', { name });
    };

    const deleteFromSheet = async (content, name) => {
      await act(async () => {
        fireEvent.click(binFor(content, name));
      });
    };

    const undo = async () => {
      await act(async () => {
        lastToast()[1].action.onAction();
      });
    };

    const stubIdeas = (ideas = IDEAS, overrides = {}) =>
      stubApi({
        list: () => json(200, { ideas }),
        remove: (path) =>
          json(200, { idea: ideas.find((idea) => idea.id === path.split('/').at(-1)) }),
        // The server erased the idea: it can only store what the request carries.
        restore: (path, { content, createdAt }) =>
          json(200, { idea: { id: path.split('/').at(-2), content, createdAt } }),
        ...overrides,
      });

    test('the bin deletes the idea and shows "Idea borrada" with Deshacer', async () => {
      stubIdeas();
      await renderSignedIn('es');
      fireEvent.click(bulb('Ver ideas para escribir (3)'));

      await deleteFromSheet('Middle idea', 'Borrar idea');

      expect(ideaRequests().at(-1)).toEqual({
        method: 'DELETE',
        path: `${IDEAS_PATH}/idea-2`,
        body: undefined,
      });
      expect(rowTexts()).toEqual(['Newest idea', 'Oldest idea']);
      const [message, options] = lastToast();
      expect(message).toBe('Idea borrada');
      expect(options.action.label).toBe('Deshacer');
      expect(options.durationMs).toBe(5000);
      expect(bulb('Ver ideas para escribir (2)')).toBeTruthy();
    });

    test('Undo sends the erased idea back to the server and puts it back in the same position', async () => {
      stubIdeas();
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (3)'));
      await deleteFromSheet('Middle idea');

      await undo();

      expect(ideaRequests().at(-1)).toEqual({
        method: 'POST',
        path: `${IDEAS_PATH}/idea-2/restore`,
        body: { content: 'Middle idea', createdAt: IDEAS[1].createdAt },
      });
      expect(rowTexts()).toEqual(['Newest idea', 'Middle idea', 'Oldest idea']);
      expect(bulb('See writing ideas (3)')).toBeTruthy();
    });

    test('Undo restores the wording the server held, not an older one this tab was showing', async () => {
      stubIdeas(IDEAS, {
        remove: () => json(200, { idea: { ...IDEAS[1], content: 'Reworded on my phone' } }),
      });
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (3)'));
      await deleteFromSheet('Middle idea');

      await undo();

      expect(rowTexts()).toEqual(['Newest idea', 'Reworded on my phone', 'Oldest idea']);
    });

    test('Undo still works when the server says the idea was already gone', async () => {
      stubIdeas(IDEAS, { remove: () => json(404, { message: 'That idea is no longer saved.' }) });
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (3)'));
      await deleteFromSheet('Middle idea');
      expect(rowTexts()).toEqual(['Newest idea', 'Oldest idea']);

      await undo();

      expect(rowTexts()).toEqual(['Newest idea', 'Middle idea', 'Oldest idea']);
    });

    test('deleting the last idea closes the sheet; Undo brings the idea and the list bulb back', async () => {
      stubIdeas([IDEAS[0]]);
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (1)'));

      await deleteFromSheet('Newest idea');

      expect(sheet()).toBeNull();
      expect(screen.queryByRole('button', { name: /See writing ideas/ })).toBeNull();
      // The faded bulb cannot take focus, so it goes to the composer.
      expect(document.activeElement).toBe(textbox());

      await undo();

      expect(bulb('See writing ideas (1)')).toBeEnabled();
      expect(bulb('See writing ideas (1)').querySelector('.writing-idea-bulb__dot')).toBeTruthy();
      expect(bulb('See writing ideas (1)').className).toContain('writing-idea-bulb--list');
    });

    test('a failed delete keeps the idea and says so', async () => {
      stubIdeas(IDEAS, { remove: () => json(500, { message: 'No se pudo borrar la idea.' }) });
      await renderSignedIn('es');
      fireEvent.click(bulb('Ver ideas para escribir (3)'));

      await deleteFromSheet('Middle idea', 'Borrar idea');

      expect(rowTexts()).toEqual(['Newest idea', 'Middle idea', 'Oldest idea']);
      expect(lastToast()).toEqual(['No se pudo borrar la idea.']);
    });

    test('a refused restore (cap reached) shows the server message and leaves the list as it is', async () => {
      const capMessage = 'Tienes 20 ideas. Escribe o borra alguna para guardar más.';
      stubIdeas(IDEAS, {
        restore: () => json(400, { code: 'writing_ideas_full', message: capMessage }),
      });
      await renderSignedIn('es');
      fireEvent.click(bulb('Ver ideas para escribir (3)'));
      await deleteFromSheet('Middle idea', 'Borrar idea');

      await undo();

      expect(lastToast()).toEqual([capMessage]);
      expect(rowTexts()).toEqual(['Newest idea', 'Oldest idea']);
    });

    test('deleting the idea opened in the composer releases it: the bulb then saves a new idea', async () => {
      let ideas = IDEAS;
      stubIdeas(IDEAS, {
        list: () => json(200, { ideas }),
        update: (path, body) => {
          const id = path.split('/').at(-1);
          ideas = ideas.map((idea) => (idea.id === id ? { ...idea, ...body } : idea));
          return json(200, { idea: ideas.find((idea) => idea.id === id) });
        },
        create: (body) => json(201, { idea: { ...IDEAS[0], id: 'idea-4', ...body } }),
      });
      await renderSignedIn();
      // Reword "Middle idea", then open the sheet and undo the reword: the idea is opened again.
      fireEvent.click(bulb('See writing ideas (3)'));
      fireEvent.click(within(sheet()).getByRole('button', { name: /Middle idea/ }));
      await act(async () => {});
      type('Middle idea, reworded');
      await act(async () => {
        fireEvent.click(bulb('Update writing idea'));
      });
      fireEvent.click(bulb('See writing ideas (3)'));
      await undo();
      expect(textbox().value).toBe('Middle idea, reworded');

      await deleteFromSheet('Middle idea');
      fireEvent.keyDown(document, { key: 'Escape' });
      await act(async () => {
        fireEvent.click(bulb('Save as a writing idea'));
      });

      expect(ideaRequests().at(-1)).toEqual({
        method: 'POST',
        path: IDEAS_PATH,
        body: { content: 'Middle idea, reworded' },
      });
      expect(ideaRequests().filter((r) => r.method === 'PATCH')).toHaveLength(2);
    });

    test('a restore that fails without a server message falls back to local copy', async () => {
      stubIdeas(IDEAS, { restore: () => Promise.reject(new TypeError('Failed to fetch')) });
      await renderSignedIn();
      fireEvent.click(bulb('See writing ideas (3)'));
      await deleteFromSheet('Middle idea');

      await undo();

      expect(lastToast()).toEqual(['Could not bring the idea back.']);
    });
  });
});
