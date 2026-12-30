import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import { JOURNAL_TOPIC_IDS } from '../../data/journalTopics.js';
import { threadComposerPath } from '../../data/journalThreads.js';
import { emitToast } from '../../lib/toastBus.js';
import { JOURNAL_ONBOARDING_SEEN_KEY } from '../../Components/JournalOnboarding/JournalOnboarding.jsx';
import { apiFetch } from '../../api/client.js';
import { FIRST_REFLECTION_STORAGE_KEY } from '../../utils/firstReflection.js';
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
vi.mock('../../lib/toastBus.js', () => ({ emitToast: vi.fn() }));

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
