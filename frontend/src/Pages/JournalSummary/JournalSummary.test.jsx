import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import JournalSummary from './JournalSummary.jsx';
import { apiFetch } from '../../api/client.js';
import { emitToast } from '../../lib/toastBus.js';
import { FIRST_REFLECTION_STORAGE_KEY } from '../../utils/firstReflection.js';

const mockUseAuth = vi.fn();
const mockUseDemoMode = vi.fn();
let lastLoadingScreenProps = null;

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, ...rest }) => <a href={to} {...rest}>{children}</a>,
}));

vi.mock('../../Context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../Context/DemoModeContext.jsx', () => ({
  useDemoMode: () => mockUseDemoMode(),
}));

vi.mock('../../Components/Navigation/Navigation.jsx', () => ({
  default: () => null,
}));

vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));
vi.mock('../../lib/toastBus.js', () => ({ emitToast: vi.fn() }));
vi.mock(
  '../../Components/JournalSummaryLoadingScreen/JournalSummaryLoadingScreen.jsx',
  async () => {
    const { useEffect } = await import('react');
    return {
      default: function MockLoadingScreen({ ready, attempt, onDone }) {
        lastLoadingScreenProps = { ready, attempt };
        useEffect(() => {
          if (ready) onDone?.();
        }, [onDone, ready]);
        return <div>loading-attempt-{attempt}</div>;
      },
    };
  },
);

const renderSummary = (locale = 'en') => {
  writeStoredLocale(locale);
  return render(
    <LocaleProvider>
      <JournalSummary />
    </LocaleProvider>,
  );
};

const quota = (used, remaining = 2 - used) => ({
  timezone: 'Europe/Madrid',
  limit: 2,
  used,
  remaining,
  resetsAt: '2026-08-02T22:00:00.000Z',
});

describe('JournalSummary page states', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    apiFetch.mockReset();
    mockUseDemoMode.mockReturnValue({
      demoMode: false,
      toggleDemoMode: vi.fn(),
    });
    lastLoadingScreenProps = null;
  });

  afterEach(() => {
    cleanup();
  });

  test('prompts guests to log in', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderSummary();
    expect(
      screen.getByText(/Sign in to view or create your weekly summary/i),
    ).toBeTruthy();
  });

  test('marks Weekly as the current view and links to Monthly', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderSummary();
    const toggle = screen.getByRole('navigation', { name: 'Reflection period' });
    expect(within(toggle).getByRole('link', { name: 'Weekly' }).getAttribute('aria-current')).toBe('page');
    expect(within(toggle).getByRole('link', { name: 'Monthly' }).getAttribute('href')).toBe(
      '/journal/summary/monthly',
    );
  });

  test('marks Monthly with a New dot when a monthly reflection waits to be generated', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    const monthly = (reflection) => ({
      month: '2026-07',
      availability: { canGenerate: true, reason: null },
      quota: { limit: 2, used: 0, remaining: 2 },
      reflection,
    });
    const route = (monthlyPayload) =>
      apiFetch.mockImplementation((path) =>
        Promise.resolve({
          ok: true,
          json: async () =>
            path === '/auth/me/monthly-reflections/current'
              ? monthlyPayload
              : { weekStart: '2026-07-23', weekEnd: '2026-07-29', quota: quota(0), entryCount: 0, minEntries: 2, summary: null },
        }),
      );

    route(monthly(null));
    renderSummary();
    const toggle = screen.getByRole('navigation', { name: 'Reflection period' });
    await waitFor(() =>
      expect(within(toggle).getByRole('link', { name: /Monthly/ }).textContent).toContain('New'),
    );
    cleanup();

    route(monthly({ opening: 'Already opened.' }));
    renderSummary();
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/auth/me/monthly-reflections/current'),
    );
    const again = screen.getByRole('navigation', { name: 'Reflection period' });
    expect(within(again).getByRole('link', { name: /Monthly/ }).textContent).not.toContain('New');
  });

  test('offers guests a free first-entry preview', () => {
    window.localStorage.removeItem(FIRST_REFLECTION_STORAGE_KEY);
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderSummary();
    expect(
      screen.getByRole('link', { name: 'Try a free preview with one entry' }).getAttribute('href'),
    ).toBe('/journal');
  });

  test('links guests back to the first reflection kept in their browser', () => {
    window.localStorage.setItem(
      FIRST_REFLECTION_STORAGE_KEY,
      JSON.stringify({
        reflection: { summaryText: 'x', mainTopics: [], bestQuote: 'x', socraticText: 'x', machiavelliText: 'x' },
        savedAt: new Date().toISOString(),
      }),
    );
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderSummary();
    expect(
      screen.getByRole('link', { name: 'See your first reflection' }).getAttribute('href'),
    ).toBe('/journal/first-reflection');
    window.localStorage.removeItem(FIRST_REFLECTION_STORAGE_KEY);
  });

  test('shows create CTA when there is quota left and there is no summary', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        weekStart: '2026-07-23',
        weekEnd: '2026-07-29',
        quota: quota(0),
        entryCount: 3,
        minEntries: 2,
        summary: null,
      }),
    });

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /CREATE SUMMARY/i }),
      ).toBeTruthy();
    });
    expect(screen.getByText(/2 of 2 summaries left this week/i)).toBeTruthy();
    expect(screen.getByText(/July 23.*July 29/i)).toBeTruthy();
  });

  test('renders stored summary sections and regenerate button when quota remains', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        weekStart: '2026-07-27',
        weekEnd: '2026-08-02',
        quota: quota(1),
        entryCount: 3,
        minEntries: 2,
        summary: {
          summaryText: 'You wrote about work and doubt.',
          mainTopics: ['Trabajo'],
          bestQuote: 'Never enough',
          socraticText: 'What proof do you have of that?',
          machiavelliText:
            'What position do you expect to gain if you keep avoiding conflict?',
          createdAt: '2026-08-02T11:00:00.000Z',
          locale: 'en',
        },
      }),
    });

    renderSummary();
    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/i)).toBeTruthy();
      expect(screen.getByText(/Never enough/i)).toBeTruthy();
      expect(screen.getByText(/What proof do you have/i)).toBeTruthy();
      expect(screen.getByRole('heading', { name: /Socrates' question/i })).toBeTruthy();
      expect(
        screen.getByText(/What position do you expect to gain if you keep avoiding/i),
      ).toBeTruthy();
      expect(
        screen.getByRole('heading', { name: /Machiavelli's challenge/i }),
      ).toBeTruthy();
      const avatar = screen.getByAltText('Socrates');
      expect(avatar.getAttribute('src')).toBe('/images/socrates.webp');
      const machiavelliAvatar = screen.getByAltText('Machiavelli');
      expect(machiavelliAvatar.getAttribute('src')).toBe(
        '/images/machiavelli.webp',
      );
      expect(
        screen.getByRole('button', { name: /REGENERATE SUMMARY/i }),
      ).toBeTruthy();
      expect(screen.getByText(/1 of 2 summaries left this week/i)).toBeTruthy();
    });
  });

  test('hides regenerate and shows the exhausted copy when quota is spent', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        weekStart: '2026-07-27',
        weekEnd: '2026-08-02',
        quota: quota(2),
        entryCount: 3,
        minEntries: 2,
        summary: {
          summaryText: 'You wrote about work and doubt.',
          mainTopics: ['Trabajo'],
          bestQuote: 'Never enough',
          socraticText: 'What proof do you have of that?',
          createdAt: '2026-08-02T11:00:00.000Z',
          locale: 'en',
          generationCount: 2,
          feedbackCount: 1,
        },
      }),
    });

    renderSummary();
    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/i)).toBeTruthy();
    });
    expect(
      screen.queryByRole('button', { name: /REGENERATE SUMMARY/i }),
    ).toBeNull();
    expect(
      screen.getByText(/You have used both summaries this week/i),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Tap a paragraph to comment/i),
    ).toBeNull();
  });

  test('hides the Machiavelli section for summaries created before it existed', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        weekStart: '2026-07-27',
        weekEnd: '2026-08-02',
        quota: quota(1),
        entryCount: 3,
        minEntries: 2,
        summary: {
          summaryText: 'You wrote about work and doubt.',
          mainTopics: ['Trabajo'],
          bestQuote: 'Never enough',
          socraticText: 'What proof do you have of that?',
          createdAt: '2026-08-02T11:00:00.000Z',
        },
      }),
    });

    renderSummary();

    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/i)).toBeTruthy();
    });
    expect(
      screen.queryByRole('heading', { name: /Machiavelli's challenge/i }),
    ).toBeNull();
  });

  test('renders demo summary immediately when demo mode is active', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderSummary();

    expect(
      screen.getByText(/turn the need for control into a virtue/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/Maybe I don't need a better plan/i),
    ).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: /REGENERATE SUMMARY/i }),
    ).toBeTruthy();
  });

  test('plays the loading ritual in demo mode then shows the same summary', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderSummary();

    fireEvent.click(screen.getByRole('button', { name: /REGENERATE SUMMARY/i }));

    expect(lastLoadingScreenProps).toEqual({ ready: true, attempt: 1 });

    await waitFor(() => {
      expect(
        screen.getByText(/turn the need for control into a virtue/i),
      ).toBeTruthy();
    });
    expect(
      screen.getByText(/Maybe I don't need a better plan/i),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /REGENERATE SUMMARY/i }),
    ).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('shows a spinner above the auth loading copy', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'loading' });
    renderSummary();
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(document.querySelector('.loading-status__spinner')).toBeTruthy();
  });

  test('shows a spinner above the summary loading copy', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockReturnValue(new Promise(() => {}));
    renderSummary();
    expect(screen.getByText('Loading summary…')).toBeTruthy();
    expect(document.querySelector('.loading-status__spinner')).toBeTruthy();
  });

  test('replaces the history text link with a footer WRITE button', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderSummary();
    expect(screen.getByText('WRITE')).toBeTruthy();
    expect(screen.queryByText('View history')).toBeNull();
  });

  const emptyCurrent = {
    weekStart: '2026-07-23',
    weekEnd: '2026-07-29',
    quota: quota(0),
    entryCount: 3,
    minEntries: 2,
    summary: null,
  };

  const mockGetThenPosts = (postImpl) => {
    apiFetch.mockImplementation((_path, options = {}) => {
      if (options.method === 'POST') return postImpl();
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => emptyCurrent,
      });
    });
  };

  test('retries generate timeouts then shows try later', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockGetThenPosts(() => Promise.reject(abortErr));

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /CREATE SUMMARY/i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /CREATE SUMMARY/i }));

    await waitFor(() => {
      expect(screen.getByText(/Please try later/i)).toBeTruthy();
    });
    const posts = apiFetch.mock.calls.filter(
      ([, options]) => options?.method === 'POST',
    );
    expect(posts).toHaveLength(3);
  });

  test('does not retry a 422 generate failure', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockGetThenPosts(() =>
      Promise.resolve({
        ok: false,
        status: 422,
        json: async () => ({ message: 'Need more entries' }),
      }),
    );

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /CREATE SUMMARY/i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /CREATE SUMMARY/i }));

    await waitFor(() => {
      expect(emitToast).toHaveBeenCalled();
    });
    const posts = apiFetch.mock.calls.filter(
      ([, options]) => options?.method === 'POST',
    );
    expect(posts).toHaveLength(1);
    expect(screen.queryByText(/Please try later/i)).toBeNull();
  });

  test('retries a 502 then shows the summary', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    let posts = 0;
    mockGetThenPosts(() => {
      posts += 1;
      if (posts === 1) {
        return Promise.resolve({
          ok: false,
          status: 502,
          json: async () => ({ message: 'generate failed' }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => ({
          weekStart: '2026-07-23',
          weekEnd: '2026-07-29',
          summary: {
            summaryText: 'You wrote about work and doubt.',
            mainTopics: ['Work'],
            bestQuote: 'Never enough',
            socraticText: 'What proof do you have of that?',
            generationCount: 1,
          },
        }),
      });
    });

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /CREATE SUMMARY/i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /CREATE SUMMARY/i }));

    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/i)).toBeTruthy();
    });
    expect(posts).toBe(2);
  });

  test('shows try later immediately when generate is rate limited', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockGetThenPosts(() =>
      Promise.resolve({
        ok: false,
        status: 429,
        json: async () => ({
          code: 'summary_rate_limited',
          message: 'Please try later.',
        }),
      }),
    );

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /CREATE SUMMARY/i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /CREATE SUMMARY/i }));

    await waitFor(() => {
      expect(screen.getByText(/Please try later/i)).toBeTruthy();
    });
    const posts = apiFetch.mock.calls.filter(
      ([, options]) => options?.method === 'POST',
    );
    expect(posts).toHaveLength(1);
  });

  test('keeps comments available when generation quota is spent', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        weekStart: '2026-07-27',
        weekEnd: '2026-08-02',
        quota: quota(2),
        entryCount: 3,
        minEntries: 2,
        summary: {
          summaryText: 'You wrote about work and doubt.',
          mainTopics: ['Trabajo'],
          bestQuote: 'Never enough',
          socraticText: 'What proof do you have of that?',
          machiavelliText: 'A challenge.',
          createdAt: '2026-08-02T11:00:00.000Z',
          locale: 'en',
          generationCount: 2,
          feedbackCount: 0,
        },
      }),
    });

    renderSummary();
    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/i)).toBeTruthy();
    });
    expect(
      screen.queryByRole('button', { name: /REGENERATE SUMMARY/i }),
    ).toBeNull();
    expect(
      screen.queryByText(/You have used both summaries this week/i),
    ).toBeNull();
    expect(screen.getByText(/0 of 2 summaries left this week/i)).toBeTruthy();
    expect(screen.getByText(/Tap a paragraph to comment/i)).toBeTruthy();
  });

  test('queues a paragraph comment, sends revise, and clears the notes', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    const current = {
      weekStart: '2026-07-27',
      weekEnd: '2026-08-02',
      quota: quota(1),
      entryCount: 3,
      minEntries: 2,
      summary: {
        summaryText: 'First insight.\n\nSecond insight.',
        mainTopics: ['Work'],
        bestQuote: 'Never enough',
        socraticText: 'What proof do you have of that?',
        machiavelliText: 'A challenge.',
        generationCount: 1,
        feedbackCount: 0,
      },
    };
    apiFetch.mockImplementation((_path, options = {}) => {
      if (options.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            weekStart: current.weekStart,
            weekEnd: current.weekEnd,
            summary: {
              ...current.summary,
              summaryText: 'Revised first insight.\n\nSecond insight.',
              feedbackCount: 1,
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => current,
      });
    });

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /First insight\./i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /First insight\./i }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Soften this.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));
    expect(screen.getByText('Soften this.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Second insight\./i }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Keep the second.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));
    expect(screen.getByText('Keep the second.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /SEND COMMENTS/i }));

    await waitFor(() => {
      expect(screen.getByText(/Revised first insight/i)).toBeTruthy();
    });
    expect(screen.queryByText('Soften this.')).toBeNull();
    expect(screen.queryByText(/Tap a paragraph to comment/i)).toBeNull();
    const revisePosts = apiFetch.mock.calls.filter(
      ([path, options]) =>
        options?.method === 'POST' &&
        path === '/auth/me/journal-summaries/current/revise',
    );
    expect(revisePosts).toHaveLength(1);
    expect(revisePosts[0][1].body.comments).toEqual([
      {
        section: 'summaryText',
        quotedText: 'First insight.',
        note: 'Soften this.',
      },
      {
        section: 'summaryText',
        quotedText: 'Second insight.',
        note: 'Keep the second.',
      },
    ]);
  });

  test('hides send comments after a revise rate limit and keeps regenerate', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    const current = {
      weekStart: '2026-07-27',
      weekEnd: '2026-08-02',
      quota: quota(1),
      entryCount: 3,
      minEntries: 2,
      summary: {
        summaryText: 'First insight.\n\nSecond insight.',
        mainTopics: ['Work'],
        bestQuote: 'Never enough',
        socraticText: 'What proof do you have of that?',
        machiavelliText: 'A challenge.',
        generationCount: 1,
        feedbackCount: 0,
      },
    };
    apiFetch.mockImplementation((_path, options = {}) => {
      if (options.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 429,
          json: async () => ({
            code: 'summary_rate_limited',
            message: 'Please try later. Wait a few minutes and try again.',
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => current,
      });
    });

    renderSummary();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /First insight\./i }),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /First insight\./i }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Soften this.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));
    fireEvent.click(screen.getByRole('button', { name: /SEND COMMENTS/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Wait a few minutes and try again/i),
      ).toBeTruthy();
    });
    expect(
      screen.queryByRole('button', { name: /SEND COMMENTS/i }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: /REGENERATE SUMMARY/i }),
    ).toBeTruthy();
  });

  test('clears unsent comments when regenerate starts', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderSummary();
    fireEvent.click(
      screen.getByRole('button', { name: /turn the need for control into a virtue/i }),
    );
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Soften this.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));
    expect(screen.getByText('Soften this.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /REGENERATE SUMMARY/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/turn the need for control into a virtue/i),
      ).toBeTruthy();
    });
    expect(screen.queryByText('Soften this.')).toBeNull();
  });

  test('hides Write links while comments are queued and shows them after removal', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderSummary();
    expect(screen.getByRole('link', { name: 'Write' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'WRITE' })).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', {
        name: /turn the need for control into a virtue/i,
      }),
    );
    expect(screen.getByRole('link', { name: 'Write' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'WRITE' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Too harsh.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));

    expect(screen.queryByRole('link', { name: 'Write' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'WRITE' })).toBeNull();
    expect(screen.getByRole('link', { name: 'History' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));

    expect(screen.getByRole('link', { name: 'Write' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'WRITE' })).toBeTruthy();
  });

  test('queues a separate comment per paragraph and marks each with a note icon', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({
      demoMode: true,
      toggleDemoMode: vi.fn(),
    });

    renderSummary();
    fireEvent.click(
      screen.getByRole('button', {
        name: /turn the need for control into a virtue/i,
      }),
    );
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Too harsh.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));

    expect(screen.getByText('Too harsh.')).toBeTruthy();
    expect(screen.getByAltText('This passage has a comment')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: /You yourself notice the limit/i }),
    );
    const secondField = screen.getByPlaceholderText('What should change?');
    expect(secondField.value).toBe('');
    fireEvent.change(secondField, { target: { value: 'I was exhausted.' } });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));

    expect(screen.getByText('Too harsh.')).toBeTruthy();
    expect(screen.getByText('I was exhausted.')).toBeTruthy();
    expect(screen.getAllByAltText('This passage has a comment')).toHaveLength(2);

    fireEvent.click(
      screen.getByRole('button', {
        name: /turn the need for control into a virtue/i,
      }),
    );
    expect(screen.getByPlaceholderText('What should change?').value).toBe(
      'Too harsh.',
    );
    fireEvent.click(screen.getByRole('button', { name: /CANCEL/i }));

    fireEvent.click(
      screen.getByRole('button', {
        name: /If you recognize that much of your planning/i,
      }),
    );
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'Sharper question.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));
    expect(screen.getByText('Sharper question.')).toBeTruthy();
    expect(screen.getAllByAltText('This passage has a comment')).toHaveLength(3);
    expect(
      document.querySelectorAll('.summary-comment-target__mark'),
    ).toHaveLength(3);
    expect(document.querySelector('.journal-summary__comment-mark')).toBeNull();
  });
});

describe('JournalSummary and Compass', () => {
  const summary = {
    id: 'sum-1',
    summaryText: 'You wrote about work.',
    mainTopics: ['Work'],
    bestQuote: 'Never enough',
    socraticText: 'What proof do you have?',
    machiavelliText: 'A challenge.',
    generationCount: 1,
    feedbackCount: 0,
  };

  const currentWith = (extra) => ({
    weekStart: '2026-07-27',
    weekEnd: '2026-08-02',
    quota: quota(1),
    entryCount: 3,
    minEntries: 2,
    summary,
    compassItemCount: 2,
    compassSuggestions: [],
    ...extra,
  });

  /** Routes the fake API by path; `responses` maps a path to a response. */
  const mockApi = (current, responses = {}) => {
    apiFetch.mockImplementation((path) => {
      if (responses[path]) return Promise.resolve(responses[path]);
      return Promise.resolve({ ok: true, status: 200, json: async () => current });
    });
  };

  const sentTo = (path) =>
    apiFetch.mock.calls.filter(([p, options]) => p === path && options?.method === 'POST');

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseDemoMode.mockReset();
    apiFetch.mockReset();
    emitToast.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: false, toggleDemoMode: vi.fn() });
    window.localStorage.removeItem('compassNudgeDismissed');
  });

  afterEach(() => {
    cleanup();
  });

  test('renders suggestions from the payload; accepting one sends it and shows Added', async () => {
    mockApi(
      currentWith({
        compassSuggestions: [
          { id: 's1', action: 'add', kind: 'memory', content: 'Building a journaling app.' },
          { id: 's2', action: 'add', kind: 'goal', content: 'Move into a product role.' },
        ],
      }),
      {
        '/auth/me/compass/suggestions/s1/accept': {
          ok: true,
          status: 200,
          json: async () => ({ item: { id: 'i1', kind: 'memory', content: 'Building a journaling app.' } }),
        },
      },
    );

    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'For your Compass' })).toBeTruthy();
    });
    expect(screen.getByText('New memory')).toBeTruthy();
    expect(screen.getByText('Move into a product role.')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Accept' })[0]);

    await waitFor(() => {
      expect(screen.getByText('Added to your Compass')).toBeTruthy();
    });
    expect(screen.queryByText('Building a journaling app.')).toBeNull();
    expect(sentTo('/auth/me/compass/suggestions/s1/accept')).toHaveLength(1);
    expect(sentTo('/auth/me/compass/suggestions/s1/accept')[0][1].body).toBeUndefined();
    expect(screen.getByText('Move into a product role.')).toBeTruthy();
  });

  test('a stale suggestion disappears with a short message', async () => {
    mockApi(
      currentWith({
        compassSuggestions: [
          {
            id: 's1',
            action: 'update',
            kind: 'memory',
            targetContent: 'Living in Madrid.',
            content: 'Moved to Valencia.',
          },
        ],
      }),
      {
        '/auth/me/compass/suggestions/s1/accept': {
          ok: false,
          status: 409,
          json: async () => ({
            code: 'compass_suggestion_stale',
            message: 'That item changed since this suggestion was made, so it was not applied.',
          }),
        },
      },
    );

    renderSummary();
    await waitFor(() => {
      expect(screen.getByText('Moved to Valencia.')).toBeTruthy();
    });
    expect(screen.getByText('Living in Madrid.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));

    await waitFor(() => {
      expect(screen.queryByText('Moved to Valencia.')).toBeNull();
    });
    expect(screen.queryByText('Added to your Compass')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'For your Compass' })).toBeNull();
    expect(emitToast).toHaveBeenCalledWith(
      'That item changed since this suggestion was made, so it was not applied.',
    );
  });

  test('editing a suggestion shows the replaced text and accepts the edited text', async () => {
    mockApi(
      currentWith({
        compassSuggestions: [
          {
            id: 's1',
            action: 'update',
            kind: 'memory',
            targetContent: 'Working at an agency.',
            content: 'Working at an agency; looking for a product role.',
          },
        ],
      }),
      {
        '/auth/me/compass/suggestions/s1/accept': {
          ok: true,
          status: 200,
          json: async () => ({ item: { id: 'i1', kind: 'memory', content: 'Product role search.' } }),
        },
      },
    );

    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Update memory · replaces');
    expect(dialog.textContent).toContain('Working at an agency.');
    const field = screen.getByLabelText('New text');
    expect(field.value).toBe('Working at an agency; looking for a product role.');
    fireEvent.change(field, { target: { value: 'Product role search.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to Compass' }));

    await waitFor(() => {
      expect(screen.getByText('Updated in your Compass')).toBeTruthy();
    });
    expect(sentTo('/auth/me/compass/suggestions/s1/accept')[0][1].body).toEqual({
      content: 'Product role search.',
    });
  });

  const editableSuggestion = {
    id: 's1',
    action: 'add',
    kind: 'goal',
    content: 'Suggested goal.',
  };
  const acceptPath = '/auth/me/compass/suggestions/s1/accept';

  const openEditAndType = async (text) => {
    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('New text'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to Compass' }));
  };

  test('a failed accept keeps the edit sheet and its text so the user can retry', async () => {
    const responses = {
      [acceptPath]: {
        ok: false,
        status: 409,
        json: async () => ({ code: 'compass_full', message: 'Goals are full.' }),
      },
    };
    mockApi(currentWith({ compassSuggestions: [editableSuggestion] }), responses);

    await openEditAndType('My careful edit.');

    await waitFor(() => {
      expect(emitToast).toHaveBeenCalledWith('Goals are full.');
    });
    expect(screen.getByLabelText('New text').value).toBe('My careful edit.');

    responses[acceptPath] = {
      ok: true,
      status: 200,
      json: async () => ({ item: { id: 'i1', kind: 'goal', content: 'My careful edit.' } }),
    };
    fireEvent.click(screen.getByRole('button', { name: 'Save to Compass' }));

    await waitFor(() => {
      expect(screen.getByText('Added to your Compass')).toBeTruthy();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentTo(acceptPath).at(-1)[1].body).toEqual({ content: 'My careful edit.' });
  });

  test('a network failure on accept keeps the edit sheet and its text', async () => {
    mockApi(currentWith({ compassSuggestions: [editableSuggestion] }));
    const routed = apiFetch.getMockImplementation();
    apiFetch.mockImplementation((path, options) =>
      path === acceptPath ? Promise.reject(new Error('offline')) : routed(path, options),
    );

    await openEditAndType('My careful edit.');

    await waitFor(() => {
      expect(emitToast).toHaveBeenCalled();
    });
    expect(screen.getByLabelText('New text').value).toBe('My careful edit.');
  });

  test('a suggestion that went stale closes the edit sheet: retrying could never work', async () => {
    mockApi(currentWith({ compassSuggestions: [editableSuggestion] }), {
      [acceptPath]: {
        ok: false,
        status: 409,
        json: async () => ({ code: 'compass_suggestion_stale', message: 'That item changed.' }),
      },
    });

    await openEditAndType('My careful edit.');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(emitToast).toHaveBeenCalledWith('That item changed.');
  });

  test('dismissing a suggestion sends it and explains it may come back', async () => {
    mockApi(
      currentWith({
        compassSuggestions: [{ id: 's1', action: 'add', kind: 'goal', content: 'Run a marathon.' }],
      }),
      {
        '/auth/me/compass/suggestions/s1/dismiss': { ok: true, status: 204, json: async () => ({}) },
      },
    );

    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    await waitFor(() => {
      expect(screen.getByText(/Dismissed\. It may come back in a few weeks/)).toBeTruthy();
    });
    expect(sentTo('/auth/me/compass/suggestions/s1/dismiss')).toHaveLength(1);
  });

  test('suggestions returned by a regenerate replace the ones on screen', async () => {
    const current = currentWith({
      compassSuggestions: [{ id: 'old', action: 'add', kind: 'goal', content: 'Old suggestion.' }],
    });
    apiFetch.mockImplementation((path, options = {}) => {
      if (options.method === 'POST' && path === '/auth/me/journal-summaries/current') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            summary: { ...summary, generationCount: 2 },
            weekStart: '2026-07-27',
            weekEnd: '2026-08-02',
            compassSuggestions: [
              { id: 'new', action: 'add', kind: 'memory', content: 'New suggestion.' },
            ],
          }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => current });
    });

    renderSummary();
    await waitFor(() => {
      expect(screen.getByText('Old suggestion.')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /REGENERATE SUMMARY/i }));

    await waitFor(() => {
      expect(screen.getByText('New suggestion.')).toBeTruthy();
    });
    expect(screen.queryByText('Old suggestion.')).toBeNull();
  });

  test('the nudge shows while Compass is empty and links to it', async () => {
    mockApi(currentWith({ compassItemCount: 0 }));
    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Let your summary know you' })).toBeTruthy();
    });
    expect(screen.getByRole('link', { name: 'Open Compass' }).getAttribute('href')).toBe(
      '/journal/compass',
    );
  });

  test('the nudge stays hidden once Compass has an item', async () => {
    mockApi(currentWith({ compassItemCount: 1 }));
    renderSummary();
    await waitFor(() => {
      expect(screen.getByText(/You wrote about work/)).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: 'Let your summary know you' })).toBeNull();
  });

  test('"Not now" hides the nudge and it stays hidden on the next visit', async () => {
    mockApi(currentWith({ compassItemCount: 0, summary: null }));
    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Not now' })).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /CREATE SUMMARY/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('heading', { name: 'Let your summary know you' })).toBeNull();

    cleanup();
    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /CREATE SUMMARY/i })).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: 'Let your summary know you' })).toBeNull();
  });

  test('queued comments get a heading with their count', async () => {
    mockApi(currentWith({ summary: { ...summary, summaryText: 'First insight.' } }));
    renderSummary();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /First insight\./i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /First insight\./i }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'I am already building one.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ADD COMMENT/i }));

    expect(screen.getByRole('heading', { name: 'Your comments · 1' })).toBeTruthy();
  });

  test('demo mode shows sample suggestions that change only local state', async () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    mockUseDemoMode.mockReturnValue({ demoMode: true, toggleDemoMode: vi.fn() });
    renderSummary();

    expect(screen.getByRole('heading', { name: 'For your Compass' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Accept' })[0]);
    await waitFor(() => {
      expect(screen.getByText('Added to your Compass')).toBeTruthy();
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
