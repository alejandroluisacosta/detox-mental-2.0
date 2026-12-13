import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
  totals: { entries: 4262, journalers: 312, members: 540, firstMonth: '2026-08' },
  monthly: [
    { month: '2026-09', entries: 1 },
    { month: '2026-10', entries: 604 },
    { month: '2026-11', entries: 688 },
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

  test('with a single completed month, last month shows its count without a change', async () => {
    const solo = {
      ...STATS,
      totals: { entries: 2, journalers: 1, members: 1, firstMonth: '2026-11' },
      monthly: [{ month: '2026-11', entries: 2 }],
      topics: [{ topic: 'work', entries: 1 }],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(solo)));

    renderPage();

    expect(await screen.findByTestId('stats-last-month')).toHaveTextContent('2');
    expect(screen.queryByTestId('stats-last-month-change')).toBeNull();
    expect(screen.getByTestId('stats-journalers')).toHaveTextContent('1');
  });

  test.each([
    ['en', 'Detox Mental in numbers'],
    ['es', 'Detox Mental en cifras'],
  ])('the %s page is titled "%s"', async (locale, title) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage(locale);

    await screen.findByTestId('stats-entries');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
  });

  test('the monthly change is formatted for the Spanish locale', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage('es');

    // Spanish uses a decimal comma and a space before the percent sign.
    expect((await screen.findByTestId('stats-last-month-change')).textContent).toMatch(/^\+13,9\s%$/);
  });

  test.each([
    ['a drop', 800, 700, '-12.5%', 'stats-page__down'],
    ['a drop that rounds to zero', 10000, 9999, '+0%', 'stats-page__up'],
  ])('the change for %s keeps its sign and colour', async (_name, before, after, text, className) => {
    const monthly = [
      { month: '2026-10', entries: before },
      { month: '2026-11', entries: after },
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...STATS, monthly })));

    renderPage();

    const change = await screen.findByTestId('stats-last-month-change');
    expect(change.textContent).toBe(text);
    expect(change.className).toBe(className);
  });

  test('the chart names the year under the first month and under each January', async () => {
    const monthly = ['2025-11', '2025-12', '2026-01', '2026-02'].map((month) => ({ month, entries: 5 }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...STATS, monthly })));

    renderPage();

    const yearsUnder = async (month) =>
      within(await screen.findByTestId(`stats-month-${month}`))
        .queryAllByText(/^\d{4}$/)
        .map((node) => node.textContent);

    expect(await yearsUnder('2025-11')).toEqual(['2025']);
    expect(await yearsUnder('2025-12')).toEqual([]);
    expect(await yearsUnder('2026-01')).toEqual(['2026']);
    expect(await yearsUnder('2026-02')).toEqual([]);
  });

  test('topics are shown with their translated names', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage('es');

    expect(await screen.findByTestId('stats-topic-reflection')).toHaveTextContent('1.384');
    expect(screen.getByTestId('stats-topic-reflection')).toHaveTextContent('Reflexión');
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
