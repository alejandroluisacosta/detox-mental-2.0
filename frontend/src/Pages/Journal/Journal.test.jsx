import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import { JOURNAL_TOPIC_IDS } from '../../data/journalTopics.js';
import { threadComposerPath } from '../../data/journalThreads.js';
import { emitToast } from '../../lib/toastBus.js';
import { JOURNAL_ONBOARDING_SEEN_KEY } from '../../Components/JournalOnboarding/JournalOnboarding.jsx';
import { apiFetch } from '../../api/client.js';
import { FIRST_REFLECTION_STORAGE_KEY } from '../../utils/firstReflection.js';
import AuthSessionToast from '../../Components/AuthSessionToast/AuthSessionToast.jsx';
import Journal from './Journal.jsx';

const mockUseAuth = vi.fn();
const mockUseDemoMode = vi.fn();
const mockUseJournalTopics = vi.fn();
const mockNavigate = vi.fn();

// Pages rendered without a router get stand-ins; inside a MemoryRouter the real
// router runs, so thread-mode tests can follow the route.
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    Link: (props) =>
      actual.useInRouterContext() ? (
        <actual.Link {...props} />
      ) : (
        <a href={props.to} {...props}>
          {props.children}
        </a>
      ),
    useNavigate: () => (actual.useInRouterContext() ? actual.useNavigate() : mockNavigate),
    useLocation: () =>
      actual.useInRouterContext() ? actual.useLocation() : { pathname: '/journal', state: null },
    useSearchParams: () =>
      actual.useInRouterContext()
        ? actual.useSearchParams()
        : [new URLSearchParams(), vi.fn()],
  };
});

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

// Inside a router, the menu's link to the plain composer is how a user leaves thread mode.
vi.mock('../../Components/Navigation/Navigation.jsx', async () => {
  const { Link, useInRouterContext } = await import('react-router-dom');
  const MockNavigation = () =>
    useInRouterContext() ? <Link to="/journal">Menu: Journal</Link> : null;
  return { default: MockNavigation };
});

vi.mock('../../Components/CloseIcon/CloseIcon.jsx', () => ({
  default: () => null,
}));

vi.mock('../../Components/JournalTopicNameModal/JournalTopicNameModal.jsx', () => ({
  default: ({ title, initialName, onDelete }) => (
    <div role="dialog" aria-label={title}>
      <span>{initialName}</span>
      {onDelete ? (
        <button type="button" onClick={onDelete}>
          Delete
        </button>
      ) : null}
    </div>
  ),
}));

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));
vi.mock('../../lib/toastBus.js', async () => ({
  ...(await vi.importActual('../../lib/toastBus.js')),
  emitToast: vi.fn(),
}));

const defaultTopicsValue = {
  customTopics: [],
  allTopics: JOURNAL_TOPIC_IDS,
  status: 'ready',
  createTopic: vi.fn(),
  renameTopic: vi.fn(),
  deleteTopic: vi.fn(),
  refreshTopics: vi.fn(),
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

describe('Journal delete custom topic', () => {
  const familyTopics = (entryCount, overrides = {}) => ({
    ...defaultTopicsValue,
    customTopics: [{ id: 't1', name: 'Family', entryCount }],
    allTopics: [...JOURNAL_TOPIC_IDS, 'Family'],
    deleteTopic: vi.fn().mockResolvedValue(undefined),
    refreshTopics: vi.fn().mockResolvedValue([{ id: 't1', name: 'Family', entryCount }]),
    ...overrides,
  });

  const openRename = () => {
    act(() => {
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Family' }));
      vi.advanceTimersByTime(500);
    });
  };

  const clickDelete = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    });
  };

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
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

  test('the create modal has no delete button', () => {
    mockUseJournalTopics.mockReturnValue(familyTopics(1));
    renderJournal();

    fireEvent.click(screen.getByRole('button', { name: 'Add topic' }));

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  test.each([
    [3, '3 entries will lose this topic. The entries are kept.'],
    [1, '1 entry will lose this topic. The entries are kept.'],
    [0, 'No entries use this topic.'],
  ])('confirm modal for %i entries says: %s', async (count, text) => {
    mockUseJournalTopics.mockReturnValue(familyTopics(count));
    renderJournal();
    openRename();

    await clickDelete();

    const dialog = screen.getByRole('dialog', { name: 'Delete topic?' });
    expect(dialog.textContent).toContain(text);
  });

  test('uses the refreshed entry count in the confirm modal', async () => {
    mockUseJournalTopics.mockReturnValue(
      familyTopics(1, {
        refreshTopics: vi.fn().mockResolvedValue([{ id: 't1', name: 'Family', entryCount: 4 }]),
      }),
    );
    renderJournal();
    openRename();

    await clickDelete();

    expect(screen.getByRole('dialog', { name: 'Delete topic?' }).textContent).toContain(
      '4 entries will lose this topic.',
    );
  });

  test('cancelling the confirm modal deletes nothing', async () => {
    const value = familyTopics(3);
    mockUseJournalTopics.mockReturnValue(value);
    renderJournal();
    openRename();
    await clickDelete();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(value.deleteTopic).not.toHaveBeenCalled();
  });

  test('confirming deletes the topic, closes the modals and deselects it', async () => {
    const value = familyTopics(3);
    mockUseJournalTopics.mockReturnValue(value);
    renderJournal();
    fireEvent.click(screen.getByRole('button', { name: 'Family' }));
    expect(screen.getByRole('button', { name: 'Family' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    openRename();
    await clickDelete();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete topic' }));
    });

    expect(value.deleteTopic).toHaveBeenCalledWith('t1');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Family' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(emitToast).toHaveBeenCalledWith('Topic deleted.');
  });

  test('keeps the confirm modal open and toasts when the delete fails', async () => {
    mockUseJournalTopics.mockReturnValue(
      familyTopics(3, {
        deleteTopic: vi.fn().mockRejectedValue(new Error('Could not delete the topic.')),
      }),
    );
    renderJournal();
    openRename();
    await clickDelete();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete topic' }));
    });

    expect(emitToast).toHaveBeenCalledWith('Could not delete the topic.');
    expect(screen.getByRole('dialog', { name: 'Delete topic?' })).toBeTruthy();
  });
});

describe('Journal delete custom topic when the entry count cannot be refreshed', () => {
  let topicsResponse;
  let requests;

  const jsonResponse = (status, body = {}) => ({
    ok: status < 400,
    status,
    json: async () => body,
  });
  const familyWith = (entryCount) =>
    jsonResponse(200, { topics: [{ id: 't1', name: 'Family', entryCount }] });
  const serverError = () => jsonResponse(500, { message: 'Could not load your topics.' });
  const networkError = () => {
    throw new TypeError('Failed to fetch');
  };

  const renderWithRealTopics = async () => {
    const { JournalTopicsProvider, useJournalTopics } = await vi.importActual(
      '../../Context/JournalTopicsContext.jsx',
    );
    mockUseJournalTopics.mockImplementation(useJournalTopics);
    writeStoredLocale('en');
    window.localStorage.setItem(JOURNAL_ONBOARDING_SEEN_KEY, 'true');
    await act(async () => {
      render(
        <LocaleProvider>
          <JournalTopicsProvider>
            <Journal />
          </JournalTopicsProvider>
        </LocaleProvider>,
      );
    });
  };

  const openRename = () => {
    act(() => {
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Family' }));
      vi.advanceTimersByTime(500);
    });
  };

  const click = async (name) => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name }));
    });
  };

  const deleteRequests = () => requests.filter((r) => r.method === 'DELETE');

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    mockUseJournalTopics.mockReset();
    emitToast.mockReset();
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    requests = [];
    apiFetch.mockImplementation(async (path, { method = 'GET' } = {}) => {
      requests.push({ path, method });
      if (method === 'DELETE') return jsonResponse(204);
      if (path === '/auth/me/journal-topics') return topicsResponse();
      return jsonResponse(200);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    console.error.mockRestore();
    apiFetch.mockReset();
  });

  test.each([
    ['no cached count, server error', undefined, serverError],
    ['no cached count, network error', undefined, networkError],
    ['a stale cached count, server error', 1, serverError],
    ['a stale cached count, network error', 1, networkError],
  ])('shows an error instead of the confirmation: %s', async (_case, cachedCount, failure) => {
    topicsResponse = () => familyWith(cachedCount);
    await renderWithRealTopics();
    openRename();
    topicsResponse = failure;

    await click('Delete');

    expect(screen.queryByRole('dialog', { name: 'Delete topic?' })).toBeNull();
    expect(emitToast.mock.calls).toEqual([['Could not delete the topic.']]);
    expect(deleteRequests()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Family' })).toBeTruthy();
  });

  test('retrying after a failed refresh confirms with the fresh count and deletes', async () => {
    topicsResponse = () => familyWith(1);
    await renderWithRealTopics();
    openRename();
    topicsResponse = serverError;
    await click('Delete');
    topicsResponse = () => familyWith(4);

    await click('Delete');

    expect(screen.getByRole('dialog', { name: 'Delete topic?' }).textContent).toContain(
      '4 entries will lose this topic.',
    );

    await click('Delete topic');

    expect(deleteRequests()).toEqual([{ path: '/auth/me/journal-topics/t1', method: 'DELETE' }]);
    expect(screen.queryByRole('button', { name: 'Family' })).toBeNull();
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

describe('Journal Books and Podcasts source', () => {
  const chipButton = (name) => screen.getByRole('button', { name });
  const pressed = (name) => chipButton(name).getAttribute('aria-pressed');
  const type = (label, value) =>
    fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
  const writeEntry = (value = 'Reading before bed.') => type('Journal text', value);
  // The composer also loads "On this day" over GET; only the POSTs save entries.
  const savedRequests = () => apiFetch.mock.calls.filter(([, options]) => options?.method === 'POST');
  const complete = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));
    });
  };

  beforeEach(() => {
    window.localStorage.clear();
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    emitToast.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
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

  test('the Books and Podcasts chips sit right before Private', () => {
    renderJournal();
    const labels = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((label) => ['Meditations', 'Books', 'Podcasts', 'Private'].includes(label));
    expect(labels).toEqual(['Meditations', 'Books', 'Podcasts', 'Private']);
  });

  test('selecting Books shows the title page with no extra tap and focuses the title when the entry is empty', () => {
    renderJournal();
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();

    fireEvent.click(chipButton('Books'));

    expect(screen.getByRole('textbox', { name: 'Title' })).toBe(document.activeElement);
    expect(screen.getByRole('textbox', { name: 'Author' })).toBeTruthy();
  });

  test('selecting Books leaves the cursor alone when the entry already has text', () => {
    renderJournal();
    writeEntry();
    screen.getByRole('textbox', { name: 'Journal text' }).focus();

    fireEvent.click(chipButton('Books'));

    expect(screen.getByRole('textbox', { name: 'Title' })).toBeTruthy();
    expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Title' }));
  });

  test('selecting Podcasts while Books is selected switches the chip and the title page, discarding what was typed', () => {
    renderJournal();
    fireEvent.click(chipButton('Books'));
    type('Title', 'Meditations');

    fireEvent.click(chipButton('Podcasts'));

    expect(pressed('Books')).toBe('false');
    expect(pressed('Podcasts')).toBe('true');
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Show' }).value).toBe('');

    fireEvent.click(chipButton('Books'));
    expect(screen.getByRole('textbox', { name: 'Title' }).value).toBe('');
  });

  test('deselecting the topic removes the title page and discards its text', () => {
    renderJournal();
    fireEvent.click(chipButton('Books'));
    type('Title', 'Meditations');

    fireEvent.click(chipButton('Books'));
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();

    fireEvent.click(chipButton('Books'));
    expect(screen.getByRole('textbox', { name: 'Title' }).value).toBe('');
  });

  test('Books counts toward the three-topic limit but can still be swapped for Podcasts', () => {
    renderJournal();
    fireEvent.click(chipButton('Work'));
    fireEvent.click(chipButton('Wisdom'));
    fireEvent.click(chipButton('Books'));

    expect(chipButton('Private').disabled).toBe(true);
    expect(chipButton('Podcasts').disabled).toBe(false);

    fireEvent.click(chipButton('Podcasts'));
    expect(pressed('Podcasts')).toBe('true');
    expect(pressed('Books')).toBe('false');
    expect(pressed('Work')).toBe('true');
    expect(pressed('Wisdom')).toBe('true');
  });

  test('the inputs enforce the same limits as the server', () => {
    renderJournal();
    fireEvent.click(chipButton('Books'));
    expect(screen.getByRole('textbox', { name: 'Title' }).maxLength).toBe(120);
    expect(screen.getByRole('textbox', { name: 'Author' }).maxLength).toBe(80);

    fireEvent.click(chipButton('Podcasts'));
    expect(screen.getByRole('textbox', { name: 'Show' }).maxLength).toBe(120);
    expect(screen.getByRole('textbox', { name: 'Episode' }).maxLength).toBe(80);
  });

  test('Complete sends the entry and its book Source in one request', async () => {
    renderJournal();
    writeEntry('A line that stayed with me.');
    fireEvent.click(chipButton('Books'));
    type('Title', 'Meditations');
    type('Author', 'Marcus Aurelius');

    await complete();

    expect(savedRequests()).toEqual([
      [
        '/auth/me/journal-entries',
        {
          method: 'POST',
          body: {
            content: 'A line that stayed with me.',
            topics: ['books'],
            source: { title: 'Meditations', author: 'Marcus Aurelius' },
          },
        },
      ],
    ]);
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
  });

  test('Complete sends the podcast Source as show and episode', async () => {
    renderJournal();
    writeEntry();
    fireEvent.click(chipButton('Podcasts'));
    type('Show', ' Founders ');
    type('Episode', '#312');

    await complete();

    expect(savedRequests()[0][1].body).toEqual({
      content: 'Reading before bed.',
      topics: ['podcasts'],
      source: { show: 'Founders', episode: '#312' },
    });
  });

  test('an untouched title page sends no source at all', async () => {
    renderJournal();
    writeEntry();
    fireEvent.click(chipButton('Books'));
    type('Title', '   ');

    await complete();

    expect(savedRequests()[0][1].body).toEqual({
      content: 'Reading before bed.',
      topics: ['books'],
    });
  });

  test('a Source typed and then discarded by deselecting is not sent', async () => {
    renderJournal();
    writeEntry();
    fireEvent.click(chipButton('Books'));
    type('Title', 'Meditations');
    fireEvent.click(chipButton('Books'));
    fireEvent.click(chipButton('Work'));

    await complete();

    expect(savedRequests()[0][1].body).toEqual({
      content: 'Reading before bed.',
      topics: ['work'],
    });
  });
});

describe('Journal saved-sources dropdown', () => {
  const SAVED = {
    book: [
      { kind: 'book', title: 'El Príncipe', author: 'Nicolás Maquiavelo' },
      { kind: 'book', title: 'Meditations', author: 'Marcus Aurelius' },
    ],
    podcast: [
      { kind: 'podcast', show: 'Founders' },
      { kind: 'podcast', show: 'Lex Fridman Podcast' },
    ],
  };
  const SOURCES_PATH = '/auth/me/journal-sources';
  let saved;

  const chipButton = (name) => screen.getByRole('button', { name });
  const sourcesRequests = () =>
    apiFetch.mock.calls.map(([path]) => path).filter((path) => path.startsWith(SOURCES_PATH));
  const selectTopic = async (name) => {
    await act(async () => {
      fireEvent.click(chipButton(name));
    });
  };
  const optionLabels = () => screen.getAllByRole('option').map((option) => option.textContent);

  beforeEach(() => {
    window.localStorage.clear();
    saved = SAVED;
    apiFetch.mockReset();
    apiFetch.mockImplementation(async (path) => {
      const kind = new URLSearchParams(path.split('?')[1]).get('kind');
      if (path.startsWith(SOURCES_PATH)) {
        return { ok: true, json: async () => ({ sources: saved[kind] }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    emitToast.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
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

  test('the chevron opens the books already used, in the order the server sent them', async () => {
    renderJournal();
    await selectTopic('Books');

    expect(sourcesRequests()).toEqual([`${SOURCES_PATH}?kind=book`]);
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show saved books' }));

    expect(screen.getByRole('listbox', { name: 'Saved books' })).toBeTruthy();
    expect(optionLabels()).toEqual([
      'El Príncipe · Nicolás Maquiavelo',
      'Meditations · Marcus Aurelius',
    ]);
  });

  test('the chevron stays hidden until there is a saved Source of that kind', async () => {
    saved = { book: SAVED.book, podcast: [] };
    renderJournal();
    await selectTopic('Podcasts');

    expect(sourcesRequests()).toEqual([`${SOURCES_PATH}?kind=podcast`]);
    expect(screen.queryByRole('button', { name: 'Show saved shows' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Show' })).toBeTruthy();

    await selectTopic('Books');
    expect(screen.getByRole('button', { name: 'Show saved books' })).toBeTruthy();
  });

  test('guests never ask for saved Sources and get no chevron', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderJournal();
    await selectTopic('Books');

    expect(sourcesRequests()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Show saved books' })).toBeNull();
  });

  test('picking a book fills title and author, overwriting both, and Complete sends them', async () => {
    renderJournal();
    fireEvent.change(screen.getByRole('textbox', { name: 'Journal text' }), {
      target: { value: 'On power.' },
    });
    await selectTopic('Books');
    fireEvent.change(screen.getByRole('combobox', { name: 'Title' }), { target: { value: 'Draft' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Author' }), { target: { value: 'Someone' } });

    fireEvent.click(screen.getByRole('button', { name: 'Show saved books' }));
    fireEvent.click(screen.getByRole('option', { name: /El Príncipe/ }));

    expect(screen.getByRole('combobox', { name: 'Title' }).value).toBe('El Príncipe');
    expect(screen.getByRole('textbox', { name: 'Author' }).value).toBe('Nicolás Maquiavelo');
    expect(screen.queryByRole('listbox')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));
    });
    const posted = apiFetch.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posted).toEqual([
      [
        '/auth/me/journal-entries',
        {
          method: 'POST',
          body: {
            content: 'On power.',
            topics: ['books'],
            source: { title: 'El Príncipe', author: 'Nicolás Maquiavelo' },
          },
        },
      ],
    ]);
  });

  test('picking a show fills only the show and keeps the episode', async () => {
    renderJournal();
    await selectTopic('Podcasts');
    fireEvent.change(screen.getByRole('textbox', { name: 'Episode' }), { target: { value: '#312' } });

    fireEvent.click(screen.getByRole('button', { name: 'Show saved shows' }));
    fireEvent.click(screen.getByRole('option', { name: 'Founders' }));

    expect(screen.getByRole('combobox', { name: 'Show' }).value).toBe('Founders');
    expect(screen.getByRole('textbox', { name: 'Episode' }).value).toBe('#312');
  });

  test('typing filters saved books by title or author, ignoring case and accents', async () => {
    saved = {
      ...SAVED,
      book: [...SAVED.book, { kind: 'book', title: 'Discourses', author: 'Epictetus' }],
    };
    renderJournal();
    await selectTopic('Books');
    const title = screen.getByRole('combobox', { name: 'Title' });

    fireEvent.change(title, { target: { value: 'PRINC' } });
    expect(optionLabels()).toEqual(['El Príncipe · Nicolás Maquiavelo']);

    fireEvent.change(title, { target: { value: 'aurel' } });
    expect(optionLabels()).toEqual(['Meditations · Marcus Aurelius']);

    fireEvent.change(title, { target: { value: 'nicolas' } });
    expect(optionLabels()).toEqual(['El Príncipe · Nicolás Maquiavelo']);

    fireEvent.change(title, { target: { value: 'Nothing like it' } });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  test('typing filters saved shows by show name', async () => {
    renderJournal();
    await selectTopic('Podcasts');

    fireEvent.change(screen.getByRole('combobox', { name: 'Show' }), { target: { value: 'fridman' } });

    expect(optionLabels()).toEqual(['Lex Fridman Podcast']);
  });

  test('the chevron shows every saved book even after one was picked', async () => {
    renderJournal();
    await selectTopic('Books');
    fireEvent.click(screen.getByRole('button', { name: 'Show saved books' }));
    fireEvent.click(screen.getByRole('option', { name: /Meditations/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Show saved books' }));

    expect(optionLabels()).toHaveLength(2);
  });

  test('arrow keys move through the saved books and Enter picks the highlighted one', async () => {
    renderJournal();
    await selectTopic('Books');
    const title = screen.getByRole('combobox', { name: 'Title' });
    const highlighted = () =>
      document.getElementById(title.getAttribute('aria-activedescendant'))?.textContent;

    fireEvent.keyDown(title, { key: 'ArrowDown' });
    expect(title.getAttribute('aria-expanded')).toBe('true');
    expect(highlighted()).toBe('El Príncipe · Nicolás Maquiavelo');

    fireEvent.keyDown(title, { key: 'ArrowDown' });
    expect(highlighted()).toBe('Meditations · Marcus Aurelius');
    fireEvent.keyDown(title, { key: 'ArrowDown' });
    expect(highlighted()).toBe('El Príncipe · Nicolás Maquiavelo');
    fireEvent.keyDown(title, { key: 'ArrowUp' });
    expect(highlighted()).toBe('Meditations · Marcus Aurelius');

    fireEvent.keyDown(title, { key: 'Enter' });

    expect(title.value).toBe('Meditations');
    expect(screen.getByRole('textbox', { name: 'Author' }).value).toBe('Marcus Aurelius');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(title.getAttribute('aria-expanded')).toBe('false');
  });

  test('Escape closes the list and keeps what was typed', async () => {
    renderJournal();
    await selectTopic('Books');
    const title = screen.getByRole('combobox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Med' } });
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.keyDown(title, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(title.value).toBe('Med');
  });

  test('tapping outside closes the list without picking', async () => {
    renderJournal();
    await selectTopic('Books');
    fireEvent.click(screen.getByRole('button', { name: 'Show saved books' }));
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Journal text' }));

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Title' }).value).toBe('');
  });
});

const threadStep = (id, content, n, createdAt) => ({
  id,
  content,
  topics: ['books', 'wisdom'],
  createdAt,
  source: null,
  thread: { id: 't1', name: 'The move', step: n },
});

const THREAD = {
  id: 't1',
  name: 'The move',
  topics: ['books', 'wisdom'],
  createdAt: '2026-10-12T09:00:00.000Z',
  latestActivityAt: '2026-10-20T09:00:00.000Z',
  stepCount: 2,
  steps: [
    threadStep('e1', 'First thought about the move.', 1, '2026-10-12T09:00:00.000Z'),
    threadStep('e2', 'Second thought about the move.', 2, '2026-10-20T09:00:00.000Z'),
  ],
};

const ok = (body, status = 200) => Promise.resolve({ ok: true, status, json: async () => body });

const stubApi = ({ threads = [THREAD] } = {}) => {
  apiFetch.mockImplementation((path, options) => {
    if (path === '/auth/me/journal-threads') return ok({ threads });
    if (options?.method === 'POST' && path.endsWith('/steps')) {
      return ok({ entry: threadStep('e3', options.body.content, 3, '2026-12-01T09:00:00.000Z') }, 201);
    }
    if (options?.method === 'POST') return ok({ entry: { id: 'x' } }, 201);
    return ok({});
  });
};

const postedRequests = () => apiFetch.mock.calls.filter(([, options]) => options?.method === 'POST');

const renderJournalAt = (path) => {
  writeStoredLocale('en');
  window.localStorage.setItem(JOURNAL_ONBOARDING_SEEN_KEY, 'true');
  return render(
    <LocaleProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/journal" element={<Journal />} />
        </Routes>
      </MemoryRouter>
    </LocaleProvider>,
  );
};

const topicChip = (name) =>
  within(screen.getByRole('group', { name: 'Journal topics' })).getByRole('button', { name });

const write = (text) =>
  fireEvent.change(screen.getByLabelText('Journal text'), { target: { value: text } });

describe('Journal composer in thread mode', () => {
  beforeEach(() => {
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
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  test("shows the next-step heading, the thread pill and the thread's Topics as disabled chips", async () => {
    stubApi();
    renderJournalAt(threadComposerPath('t1'));

    expect(await screen.findByRole('button', { name: /The move/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's the next step?");

    const topics = within(screen.getByRole('group', { name: 'Journal topics' })).getAllByRole(
      'button',
    );
    expect(topics.length).toBeGreaterThan(0);
    expect(topics.every((button) => button.disabled)).toBe(true);
    expect(
      topics.filter((button) => button.getAttribute('aria-pressed') === 'true').map((b) => b.textContent),
    ).toEqual(['Wisdom', 'Books']);
    expect(screen.queryByRole('button', { name: 'Add topic' })).toBeNull();
    // A Step is saved without a Source, so the Books title page stays hidden.
    expect(screen.queryByLabelText('Title')).toBeNull();
  });

  test('COMPLETE posts only the text to the steps endpoint, then returns to the normal composer', async () => {
    stubApi();
    renderJournalAt(threadComposerPath('t1'));
    await screen.findByRole('button', { name: /The move/ });

    write('  Third thought.  ');
    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's on your mind?"),
    );
    expect(postedRequests()).toEqual([
      ['/auth/me/journal-threads/t1/steps', { method: 'POST', body: { content: 'Third thought.' } }],
    ]);
    expect(screen.getByLabelText('Journal text').value).toBe('');
    expect(topicChip('Books').disabled).toBe(false);
  });

  test('the pill opens the whole thread oldest first, ending in "Your next step"', async () => {
    stubApi();
    renderJournalAt(threadComposerPath('t1'));

    fireEvent.click(await screen.findByRole('button', { name: /The move/ }));

    const sheet = screen.getByRole('dialog', { name: 'The move' });
    const items = within(sheet).getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toHaveLength(3);
    expect(items[0]).toContain('First thought about the move.');
    expect(items[0]).toContain('Step 1');
    expect(items[1]).toContain('Second thought about the move.');
    expect(items[1]).toContain('Step 2');
    expect(items[2]).toContain('Your next step');

    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    expect(screen.queryByRole('dialog', { name: 'The move' })).toBeNull();
  });

  test('a Step written from a Writing Idea sends its id once, and the idea leaves the list', async () => {
    stubApi();
    const answer = apiFetch.getMockImplementation();
    const ideas = [{ id: 'idea-1', content: 'Call Ana', createdAt: '2026-12-01T09:00:00.000Z' }];
    apiFetch.mockImplementation((path, options) =>
      path === '/auth/me/writing-ideas' ? ok({ ideas }) : answer(path, options),
    );
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    renderJournalAt(threadComposerPath('t1'));
    await screen.findByRole('button', { name: /The move/ });
    fireEvent.click(await screen.findByRole('button', { name: 'See writing ideas (1)' }));
    fireEvent.click(screen.getByRole('button', { name: /Call Ana/ }));

    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));
    await screen.findByRole('heading', { level: 1, name: "What's on your mind?" });
    expect(screen.queryByRole('button', { name: /See writing ideas/ })).toBeNull();
    write('A loose entry.');
    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() => expect(postedRequests()).toHaveLength(2));
    expect(postedRequests()).toEqual([
      [
        '/auth/me/journal-threads/t1/steps',
        { method: 'POST', body: { content: 'Call Ana', writingIdeaId: 'idea-1' } },
      ],
      ['/auth/me/journal-entries', { method: 'POST', body: { content: 'A loose entry.', topics: [] } }],
    ]);
  });

  test('leaving thread mode without writing returns to the normal composer', async () => {
    stubApi();
    renderJournalAt(threadComposerPath('t1'));
    await screen.findByRole('button', { name: /The move/ });

    fireEvent.click(screen.getByRole('link', { name: 'Menu: Journal' }));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's on your mind?");
    expect(screen.queryByRole('button', { name: /The move/ })).toBeNull();
    fireEvent.click(topicChip('Work'));
    write('A loose entry.');
    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() => expect(postedRequests()).toHaveLength(1));
    expect(postedRequests()[0]).toEqual([
      '/auth/me/journal-entries',
      { method: 'POST', body: { content: 'A loose entry.', topics: ['work'] } },
    ]);
  });

  test('the X beside the pill returns to the normal composer, keeping the text', async () => {
    stubApi();
    renderJournalAt(threadComposerPath('t1'));
    await screen.findByRole('button', { name: /The move/ });
    write('Not a step after all.');

    fireEvent.click(screen.getByRole('button', { name: 'Leave thread' }));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's on your mind?");
    expect(screen.queryByRole('button', { name: /The move/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave thread' })).toBeNull();
    expect(screen.getByLabelText('Journal text').value).toBe('Not a step after all.');
    fireEvent.click(topicChip('Work'));
    fireEvent.click(screen.getByRole('button', { name: 'COMPLETE' }));

    await waitFor(() => expect(postedRequests()).toHaveLength(1));
    expect(postedRequests()[0]).toEqual([
      '/auth/me/journal-entries',
      { method: 'POST', body: { content: 'Not a step after all.', topics: ['work'] } },
    ]);
  });

  test('a thread that is not the user\'s falls back to the normal composer with a message', async () => {
    stubApi({ threads: [] });
    renderJournalAt(threadComposerPath('someone-elses'));

    await waitFor(() => expect(emitToast).toHaveBeenCalledWith('Thread not found.'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's on your mind?");
    expect(topicChip('Work').disabled).toBe(false);
  });
});

describe('Journal "on this day" thread actions', () => {
  const entry = {
    id: 'e1',
    content: 'A year ago I wrote this\nand more.',
    topics: [],
    createdAt: '2025-11-19T08:47:00.000Z',
    thread: null,
  };

  beforeEach(() => {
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
    window.scrollTo = () => {};
    let started = null;
    apiFetch.mockImplementation((path, options) => {
      if (path.startsWith('/auth/me/journal-memory')) {
        return ok({
          today: '2026-11-19',
          memory: { horizon: '1y', date: '2025-11-19', entries: [entry] },
        });
      }
      if (path === '/auth/me/journal-threads' && options?.method === 'POST') {
        const { name } = options.body;
        started = {
          id: 't9',
          name,
          topics: [],
          stepCount: 1,
          steps: [{ ...entry, thread: { id: 't9', name, step: 1 } }],
        };
        return ok({ thread: started }, 201);
      }
      if (path === '/auth/me/journal-threads') return ok({ threads: [started] });
      return ok({});
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  const openMemory = async () =>
    fireEvent.click(await screen.findByRole('button', { name: /one year ago today/i }));

  const startThreadNamed = async (name) => {
    fireEvent.click(screen.getByRole('button', { name: 'Start thread' }));
    fireEvent.change(screen.getByLabelText('Thread name'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'START' }));
    await waitFor(() => expect(screen.queryByLabelText('Thread name')).toBeNull());
  };

  test('"Start thread" sends the entry id and name, and the entry stays a Step after reopening', async () => {
    renderJournalAt('/journal');
    await openMemory();
    await startThreadNamed('Anniversary idea');

    expect(postedRequests()).toEqual([
      [
        '/auth/me/journal-threads',
        { method: 'POST', body: { entryId: 'e1', name: 'Anniversary idea' } },
      ],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await openMemory();
    expect(screen.getByText('Step 1 · Anniversary idea')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start thread' })).toBeNull();
  });

  test('"Continue thread" closes the sheet and opens the composer in thread mode', async () => {
    renderJournalAt('/journal');
    await openMemory();
    await startThreadNamed('Anniversary idea');

    fireEvent.click(screen.getByRole('link', { name: 'Continue thread' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: /Anniversary idea/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("What's the next step?");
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

  // The app keeps the toast on every page, so it outlives the composer that showed it.
  const renderApp = async ({ Router = MemoryRouter, ...routerProps } = { initialEntries: ['/journal'] }) => {
    const { emitToast: showToast } = await vi.importActual('../../lib/toastBus.js');
    emitToast.mockImplementation(showToast);
    writeStoredLocale('en');
    window.localStorage.setItem(JOURNAL_ONBOARDING_SEEN_KEY, 'true');
    const view = render(
      <StrictMode>
        <LocaleProvider>
          <Router {...routerProps}>
            <AuthSessionToast />
            <Routes>
              <Route path="/journal" element={<Journal />} />
              <Route path="/journal/history" element={
                  <>
                    <Link to="/journal">Back</Link>
                    <Link to={threadComposerPath('t1')}>Continue thread</Link>
                  </>
                } />
            </Routes>
          </Router>
        </LocaleProvider>
      </StrictMode>,
    );
    await act(async () => {});
    return view;
  };
  const click = (el) =>
    act(async () => {
      fireEvent.click(el);
    });
  const leave = () => click(screen.getByRole('link', { name: /history/i }));
  const tapUndo = () => click(screen.getByRole('button', { name: 'Undo' }));

  /** A server that remembers its ideas and entries; a write to an unknown idea is a 404. */
  const stubServer = (ideas = [], overrides = {}) => {
    let stored = ideas;
    let created = 0;
    const gone = () => json(404, { message: 'That idea is no longer saved.' });
    const find = (path) => stored.find(({ id }) => path.split('/').includes(id));
    const erase = (idea) => {
      stored = stored.filter((item) => item !== idea);
    };
    const entries = [];
    const write = (body) => {
      entries.push(body.content);
      erase(stored.find(({ id }) => id === body.writingIdeaId));
      return json(201, { entry: { id: `entry-${entries.length}` } });
    };
    stubApi({
      list: () => json(200, { ideas: stored }),
      create: (body) => {
        created += 1;
        const idea = { ...SAVED_IDEA, id: `created-${created}`, ...body };
        stored = [idea, ...stored];
        return json(201, { idea });
      },
      remove: (path) => {
        const idea = find(path);
        if (!idea) return gone();
        erase(idea);
        return json(200, { idea });
      },
      update: (path, body) => {
        const idea = find(path);
        if (!idea) return gone();
        stored = stored.map((item) => (item === idea ? { ...idea, ...body } : item));
        return json(200, { idea: find(path) });
      },
      restore: (path, body) => {
        const idea = { ...SAVED_IDEA, id: path.split('/').at(-2), ...body };
        stored = [idea, ...stored];
        return json(200, { idea });
      },
      saveEntry: write,
      ...overrides,
    });
    const answer = apiFetch.getMockImplementation();
    apiFetch.mockImplementation((path, options) => {
      if (path === '/auth/me/journal-threads') return json(200, { threads: [THREAD] });
      if (path.endsWith('/steps')) return write(options.body);
      return answer(path, options);
    });
    return { ideas: () => stored.map(({ content }) => content), entries: () => entries };
  };

  /** The server handles the next `method` request to `part` at once; its answer waits for release(). */
  const holdAnswer = (method, part) => {
    const answer = apiFetch.getMockImplementation();
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let held = false;
    apiFetch.mockImplementation((path, options = {}) => {
      const result = answer(path, options);
      if (held || (options.method ?? 'GET') !== method || !path.includes(part)) return result;
      held = true;
      return gate.then(() => result);
    });
    return () =>
      act(async () => {
        release();
      });
  };

  const openFromSheet = async (content) => {
    await click(screen.getByRole('button', { name: /See writing ideas/ }));
    await click(screen.getByRole('button', { name: content }));
  };
  const completeButton = () => screen.getByRole('button', { name: 'COMPLETE' });

  describe('Undo after leaving the journal', () => {
    test('undoing a save brings the user back to the composer with the text', async () => {
      const stored = stubServer();
      await renderApp();
      type('A thought for later');
      await click(bulb());
      await leave();
      expect(screen.queryByRole('textbox')).toBeNull();

      await tapUndo();

      expect(textbox().value).toBe('A thought for later');
      expect(stored.ideas()).toEqual([]);
    });

    test('undoing a reword restores the old wording and brings back the edited text, idea opened', async () => {
      const stored = stubServer([SAVED_IDEA]);
      await renderApp();
      await click(bulb('See writing ideas (1)'));
      await click(screen.getByRole('button', { name: /The talk with Marta/ }));
      type('Marta, reworded');
      await click(bulb('Update writing idea'));
      await leave();

      await tapUndo();

      expect(textbox().value).toBe('Marta, reworded');
      expect(bulb('Update writing idea')).toBeEnabled();
      expect(stored.ideas()).toEqual([SAVED_IDEA.content]);
    });

    test('back in the journal, the text joins what was typed there and the idea leaves the list', async () => {
      stubServer();
      await renderApp();
      type('First thought');
      await click(bulb());
      await leave();
      await click(screen.getByRole('link', { name: 'Back' }));
      type('Second thought');

      await tapUndo();

      expect(textbox().value).toBe('First thought\nSecond thought');
      type('');
      expect(screen.queryByRole('button', { name: /See writing ideas/ })).toBeNull();
    });

    test('text brought back once does not come back after it is cleared and the page is left', async () => {
      stubServer();
      await renderApp();
      type('First thought');
      await click(bulb());
      await leave();
      await tapUndo();
      type('');

      await leave();
      await click(screen.getByRole('link', { name: 'Back' }));

      expect(textbox().value).toBe('');
    });

    test('when the undo fails, the idea stays saved', async () => {
      const stored = stubServer([], {
        remove: () => json(500, { message: 'Could not delete the idea.' }),
      });
      await renderApp();
      type('A thought for later');
      await click(bulb());
      await leave();

      await tapUndo();

      expect(screen.getByRole('status')).toHaveTextContent('Could not delete the idea.');
      expect(stored.ideas()).toEqual(['A thought for later']);
    });

    test('an undo already used is not applied again by Back, Forward or a reload', async () => {
      stubServer();
      window.history.replaceState(null, '', '/journal');
      const view = await renderApp({ Router: BrowserRouter });
      type('First thought');
      await click(bulb());
      await leave();
      await tapUndo();
      expect(textbox().value).toBe('First thought');

      view.unmount();
      const reloaded = await renderApp({ Router: BrowserRouter });
      expect(textbox().value).toBe('');

      window.history.back();
      await screen.findByRole('link', { name: 'Back' });
      window.history.forward();
      expect((await screen.findByRole('textbox')).value).toBe('');
      reloaded.unmount();
      window.history.replaceState(null, '', '/');
    });

    test('an idea restored after leaving and coming back is listed at once', async () => {
      stubServer([SAVED_IDEA]);
      await renderApp();
      await click(bulb('See writing ideas (1)'));
      await click(screen.getByRole('button', { name: 'Delete idea' }));
      await leave();
      await click(screen.getByRole('link', { name: 'Back' }));

      await tapUndo();

      expect(bulb('See writing ideas (1)')).toBeEnabled();
    });

    test('back in the journal in thread mode, the undone text joins the Step being written', async () => {
      stubServer();
      await renderApp();
      type('First thought');
      await click(bulb());
      await leave();
      await click(screen.getByRole('link', { name: 'Continue thread' }));
      type('My step');

      await tapUndo();

      expect(textbox().value).toBe('First thought\nMy step');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("What's the next step?");
    });
  });

  describe('Undo mixed with opening, saving and completing', () => {
    const OTHER = 'Seneca on time';

    test('undone text stays when another idea is opened from the sheet behind it', async () => {
      const server = stubServer([{ ...SAVED_IDEA, content: OTHER }]);
      await renderApp();
      type('First thought');
      await click(bulb());
      await click(bulb('See writing ideas (2)'));
      await tapUndo();

      await click(screen.getByRole('button', { name: new RegExp(`^${OTHER}`) }));
      expect(textbox().value).toBe(`First thought\n${OTHER}\n`);
      await click(completeButton());

      expect(server.entries()).toEqual([`First thought\n${OTHER}`]);
      expect(server.ideas()).toEqual([]);
    });

    test.each([
      ['an entry', '/journal', '/journal-entries'],
      ['a Step', threadComposerPath('t1'), '/steps'],
    ])('text undone while %s is being saved is still there afterwards', async (_, path, endpoint) => {
      const server = stubServer();
      await renderApp({ initialEntries: [path] });
      type('First thought');
      await click(bulb());
      type('Second thought');
      const release = holdAnswer('POST', endpoint);
      await click(completeButton());
      await tapUndo();

      await release();

      expect(textbox().value).toBe('First thought');
      expect(server.entries()).toEqual(['Second thought']);
      expect(server.ideas()).toEqual([]);
    });

    test.each([
      ['an entry', '/journal', '/journal-entries'],
      ['a Step', threadComposerPath('t1'), '/steps'],
    ])('text whose undo was still running when %s was sent is kept', async (_, path, endpoint) => {
      const server = stubServer();
      await renderApp({ initialEntries: [path] });
      type('First thought');
      await click(bulb());
      type('Second thought');
      const releaseUndo = holdAnswer('DELETE', IDEAS_PATH);
      const releaseSave = holdAnswer('POST', endpoint);
      await tapUndo();
      await click(completeButton());

      await releaseUndo();
      await releaseSave();

      expect(textbox().value).toBe('First thought');
      expect(server.entries()).toEqual(['Second thought']);
    });

    test('a reword undone while an entry is being saved keeps the text and its opened idea', async () => {
      const server = stubServer([SAVED_IDEA]);
      await renderApp();
      await openFromSheet(/^The talk with Marta/);
      type('Marta, reworded');
      await click(bulb('Update writing idea'));
      type('Another entry');
      const releaseUndo = holdAnswer('PATCH', IDEAS_PATH);
      const releaseSave = holdAnswer('POST', '/journal-entries');
      await tapUndo();
      await click(completeButton());

      await releaseUndo();
      await releaseSave();

      expect(textbox().value).toBe('Marta, reworded');
      expect(bulb('Update writing idea')).toBeEnabled();
      expect(server.ideas()).toEqual([SAVED_IDEA.content]);
    });

    test('undoing a save after opening that idea keeps one copy of the text, free to save again', async () => {
      const server = stubServer();
      await renderApp();
      type('First thought');
      await click(bulb());
      await openFromSheet(/^First thought/);
      type('First thought\nand more');

      await tapUndo();
      expect(textbox().value).toBe('First thought\nand more');
      await click(bulb('Save as a writing idea'));

      expect(server.ideas()).toEqual(['First thought\nand more']);
    });

    test('undoing a save brings the text back when the opened idea was rewritten in the field', async () => {
      stubServer();
      await renderApp();
      type('First thought');
      await click(bulb());
      await openFromSheet(/^First thought/);
      type('Something else');

      await tapUndo();

      expect(textbox().value).toBe('First thought\nSomething else');
    });

    test('undoing a reword after opening the idea again keeps one copy of the text', async () => {
      const server = stubServer([SAVED_IDEA]);
      await renderApp();
      await openFromSheet(/^The talk with Marta/);
      type('Marta, reworded');
      await click(bulb('Update writing idea'));
      await openFromSheet(/^Marta, reworded/);

      await tapUndo();

      expect(textbox().value).toBe('Marta, reworded\n');
      expect(bulb('Update writing idea')).toBeEnabled();
      expect(server.ideas()).toEqual([SAVED_IDEA.content]);
    });

    test.each(['save', 'reword'])(
      'an older %s undone while the same idea is being reworded does not erase the new wording',
      async (older) => {
        const server = stubServer(older === 'reword' ? [SAVED_IDEA] : []);
        await renderApp();
        if (older === 'reword') await openFromSheet(/^The talk with Marta/);
        type('First thought');
        await click(bulb(older === 'reword' ? 'Update writing idea' : undefined));
        await openFromSheet(/^First thought/);
        type('Newest wording');
        const release = holdAnswer('PATCH', IDEAS_PATH);
        await click(bulb('Update writing idea'));
        await tapUndo();

        await release();

        expect(server.ideas()).toEqual(['Newest wording']);
        expect(screen.getByRole('status')).toHaveTextContent('Idea updated');
        await tapUndo();
        expect(textbox().value).toBe('Newest wording');
        expect(server.ideas()).toEqual(['First thought']);
      },
    );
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

    test('COMPLETAR sends the Source and the opened idea id together', async () => {
      stubApi({ list: listIdeas() });
      await renderSignedIn();
      await openIdea('Seneca on time');
      fireEvent.click(screen.getByRole('button', { name: 'Books' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Letters' } });

      await act(async () => {
        fireEvent.click(complete());
      });

      expect(entryRequests()).toEqual([
        {
          content: 'Seneca on time',
          topics: ['books'],
          source: expect.objectContaining({ title: 'Letters' }),
          writingIdeaId: 'idea-old',
        },
      ]);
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
