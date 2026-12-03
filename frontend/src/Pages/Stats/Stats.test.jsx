import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import Stats from './Stats.jsx';

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, ...props }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const STATS = {
  generatedAt: '2026-12-03T12:00:00.000Z',
  minGroupSize: 10,
  totals: { entries: 4262, journalers: 312, members: 540 },
  monthly: [
    { month: '2026-09', entries: null, journalers: null },
    { month: '2026-10', entries: 604, journalers: 133 },
    { month: '2026-11', entries: 688, journalers: 149 },
  ],
  topics: [
    { topic: 'reflection', entries: 1384 },
    { topic: 'work', entries: 876 },
  ],
};

const jsonResponse = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });

const renderPage = (locale = 'en') => {
  writeStoredLocale(locale);
  return render(
    <LocaleProvider>
      <Stats />
    </LocaleProvider>,
  );
};

describe('Stats', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  test('loads the public stats endpoint and shows the all-time totals', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(STATS));
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    expect(await screen.findByTestId('stats-entries')).toHaveTextContent('4,262');
    expect(screen.getByTestId('stats-journalers')).toHaveTextContent('312');
    expect(screen.getByTestId('stats-members')).toHaveTextContent('540');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/public\/stats$/);
  });

  test('compares the last completed month with the one before', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage();

    expect(await screen.findByTestId('stats-last-month')).toHaveTextContent('688');
    expect(screen.getByTestId('stats-last-month-change')).toHaveTextContent('+13.9%');
  });

  test('a month withheld for privacy says so instead of showing a number', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage();

    const september = await screen.findByTestId('stats-month-2026-09');
    expect(september).toHaveTextContent(/fewer than 10 people/i);
    expect(screen.getByTestId('stats-month-2026-10')).toHaveTextContent('604');
  });

  test('topics are shown with their translated names', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage('es');

    expect(await screen.findByTestId('stats-topic-reflection')).toHaveTextContent('1.384');
    expect(screen.getByTestId('stats-topic-reflection')).toHaveTextContent('Reflexión');
  });

  test('while fewer than 10 people have journaled, no journal totals are shown', async () => {
    const early = {
      ...STATS,
      totals: { entries: null, journalers: null, members: 7 },
      monthly: [],
      topics: [],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(early)));

    renderPage();

    expect(await screen.findByText(/once 10 people have journaled/i)).toBeTruthy();
    expect(screen.queryByTestId('stats-entries')).toBeNull();
  });

  test('a failed load shows an error and retrying loads the stats', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'x' }, false))
      .mockResolvedValueOnce(jsonResponse(STATS));
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));

    expect(await screen.findByTestId('stats-entries')).toHaveTextContent('4,262');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
