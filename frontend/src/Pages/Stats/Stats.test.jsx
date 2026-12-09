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

  test('the headline starts at the month of the first entry, not the first charted month', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(STATS)));

    renderPage();

    expect(
      await screen.findByText('Since August 2026, 312 people have written 4,262 journal entries on Detox Mental.'),
    ).toBeTruthy();
  });

  test('the headline reads naturally for one person and one entry in the current month', async () => {
    const first = {
      ...STATS,
      totals: { entries: 1, journalers: 1, members: 1, firstMonth: '2026-12' },
      monthly: [],
      topics: [],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(first)));

    renderPage();

    expect(
      await screen.findByText('Since December 2026, 1 person has written 1 journal entry on Detox Mental.'),
    ).toBeTruthy();
  });

  test('the Spanish headline agrees with a single person', async () => {
    const first = {
      ...STATS,
      totals: { entries: 3, journalers: 1, members: 1, firstMonth: '2026-12' },
      monthly: [],
      topics: [],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(first)));

    renderPage('es');

    expect(
      await screen.findByText('Desde diciembre de 2026, 1 persona ha escrito 3 entradas en Detox Mental.'),
    ).toBeTruthy();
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
