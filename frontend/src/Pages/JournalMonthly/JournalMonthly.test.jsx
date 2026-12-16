import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider } from '../../Context/LocaleContext.jsx';
import { writeStoredLocale } from '../../utils/locale.js';
import { apiFetch } from '../../api/client.js';
import JournalMonthly from './JournalMonthly.jsx';

const mockUseAuth = vi.fn();

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, ...rest }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock('../../Context/AuthContext.jsx', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('../../Components/Navigation/Navigation.jsx', () => ({ default: () => null }));
vi.mock('../../api/client.js', () => ({ apiFetch: vi.fn() }));

const originalPointerEvent = window.PointerEvent;
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalScrollTo = window.scrollTo;

beforeAll(() => {
  window.scrollTo = () => {};
  // jsdom has no PointerEvent, so fireEvent.pointer* would drop clientX.
  if (!window.PointerEvent) {
    window.PointerEvent = class PointerEvent extends MouseEvent {};
  }
  // jsdom lays nothing out; give the story stage a 400px-wide box.
  HTMLElement.prototype.getBoundingClientRect = () => ({
    left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800, x: 0, y: 0,
  });
});

afterAll(() => {
  window.PointerEvent = originalPointerEvent;
  HTMLElement.prototype.getBoundingClientRect = originalRect;
  window.scrollTo = originalScrollTo;
});

const factsPayload = (count = {}) => ({
  month: '2026-11',
  timezone: 'Europe/Madrid',
  facts: {
    count: {
      entryCount: 6,
      daysWritten: [1, 3, 7, 20, 30],
      previousMonthCount: 1,
      longestGap: 12,
      ...count,
    },
  },
});

const fullFacts = () => {
  const payload = factsPayload();
  payload.facts = {
    ...payload.facts,
    words: {
      total: 12345,
      bookPages: 31,
      readMinutes: 54,
      longestEntry: { date: '2026-11-05', words: 1520 },
    },
    rhythm: {
      partsOfDay: { morning: 1, afternoon: 2, night: 3, lateNight: 0 },
      dominantPart: 'night',
      usualTime: '23:40',
      topWeekday: { weekday: 1, count: 2 },
      weekendCount: 1,
    },
    topics: {
      topicOfMonth: 'work',
      perTopic: [
        { topic: 'work', count: 4 },
        { topic: 'Running', count: 1 },
      ],
    },
    repeatedWord: 'lluvia',
  };
  return payload;
};

const FACTS_PATH = '/auth/me/monthly-reflections/current/facts';
const ACK_PATH = '/auth/me/monthly-reflections/acknowledgement';

const json = (payload, ok = true) => ({ ok, json: async () => payload });

// Routes requests the way the backend does: facts, and the per-user
// acknowledgement that a POST sets.
const respondWith = (payload, { acknowledged = true, acknowledgeFails = false } = {}) => {
  let serverAcknowledged = acknowledged;
  apiFetch.mockImplementation(async (path, options = {}) => {
    if (path === FACTS_PATH) return json(payload);
    if (path === ACK_PATH && (options.method ?? 'GET') === 'GET') {
      return json({ acknowledged: serverAcknowledged });
    }
    if (path === ACK_PATH && options.method === 'POST') {
      if (acknowledgeFails) return json({ message: 'down' }, false);
      serverAcknowledged = true;
      return json({ acknowledged: true });
    }
    throw new Error(`unexpected request ${options.method ?? 'GET'} ${path}`);
  });
};

const ackRequests = () =>
  apiFetch.mock.calls.filter(([path, options]) => path === ACK_PATH && options?.method === 'POST');

const renderMonthly = (locale = 'en') => {
  writeStoredLocale(locale);
  return render(
    <LocaleProvider>
      <JournalMonthly />
    </LocaleProvider>,
  );
};

const story = () => screen.getByRole('dialog');
const stage = () => story().querySelector('.monthly-story__stage');
const tap = (x) => {
  fireEvent.pointerDown(stage(), { clientX: x, clientY: 400 });
  fireEvent.pointerUp(stage(), { clientX: x, clientY: 400 });
};
const swipe = (fromX, toX, { fromY = 400, toY = 400 } = {}) => {
  fireEvent.pointerDown(stage(), { clientX: fromX, clientY: fromY });
  fireEvent.pointerUp(stage(), { clientX: toX, clientY: toY });
};
const key = (name) => fireEvent.keyDown(window, { key: name });

describe('JournalMonthly', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
  });

  afterEach(() => cleanup());

  test('asks guests to sign in and loads nothing', () => {
    mockUseAuth.mockReturnValue({ user: null, status: 'ready' });
    renderMonthly();
    expect(screen.getByText('Sign in to see your monthly reflection.')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('marks Monthly as the current view and links back to Weekly', async () => {
    respondWith(factsPayload());
    renderMonthly();
    const toggle = screen.getByRole('navigation', { name: 'Reflection period' });
    expect(within(toggle).getByRole('link', { name: 'Monthly' }).getAttribute('aria-current')).toBe('page');
    expect(within(toggle).getByRole('link', { name: 'Weekly' }).getAttribute('href')).toBe('/journal/summary');
    await screen.findByRole('dialog');
  });

  test('opens the story on the cover with the open month from the facts endpoint', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog', { name: 'Your November' });
    expect(apiFetch).toHaveBeenCalledWith(FACTS_PATH);
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('tapping the right side moves to the count slide and the left side moves back', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');

    tap(300);
    const lead = within(story()).getByText('times you sat down to write');
    expect(lead.previousElementSibling.textContent).toBe('6');
    expect(within(story()).getByText('+5 more than in October')).toBeTruthy();
    expect(within(story()).getByText('You never went more than 12 days without writing.')).toBeTruthy();
    const calendar = within(story()).getByLabelText('Days you wrote');
    const written = [...calendar.querySelectorAll('.monthly-story__day--written')].map((d) => d.textContent);
    expect(written).toEqual(['1', '3', '7', '20', '30']);

    tap(100);
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('swiping left moves forward, swiping right moves back, and a vertical drag does nothing', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');

    swipe(300, 200);
    expect(within(story()).getByText('times you sat down to write')).toBeTruthy();

    swipe(300, 290, { fromY: 400, toY: 300 });
    expect(within(story()).getByText('times you sat down to write')).toBeTruthy();

    swipe(100, 250);
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('arrow keys and space navigate; the end slide replays from the cover', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key(' ');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
    expect(within(story()).getByText('Until December')).toBeTruthy();

    key('ArrowLeft');
    expect(within(story()).getByText('times you sat down to write')).toBeTruthy();

    key('ArrowRight');
    fireEvent.click(within(story()).getByRole('button', { name: 'Watch again' }));
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('space on a focused button presses it instead of moving the story', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');
    const close = within(story()).getByRole('button', { name: 'Close' });
    close.focus();
    fireEvent.keyDown(close, { key: ' ' });
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('groups thousands in the entry count', async () => {
    respondWith(factsPayload({ entryCount: 1234 }));
    renderMonthly('es');
    await screen.findByRole('dialog');
    tap(300);
    const lead = within(story()).getByText('veces te sentaste a escribir');
    expect(lead.previousElementSibling.textContent).toBe('1.234');
  });

  test('Escape closes the story, unlocks the page, and the page can replay it', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');
    expect(document.body.style.position).toBe('fixed');

    key('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.position).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /Watch your November as a story/ }));
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('the close button closes the story', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');
    fireEvent.click(within(story()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('leaves out the comparison without a previous month and the gap line with one writing day', async () => {
    respondWith(factsPayload({ entryCount: 1, daysWritten: [9], previousMonthCount: 0, longestGap: 0 }));
    renderMonthly();
    await screen.findByRole('dialog');
    tap(300);
    expect(within(story()).getByText('time you sat down to write')).toBeTruthy();
    expect(within(story()).queryByText(/than in October|as in October/)).toBeNull();
    expect(within(story()).queryByText(/without writing/)).toBeNull();
  });

  test('says when the month had fewer entries than the previous one', async () => {
    respondWith(factsPayload({ entryCount: 3, previousMonthCount: 5 }));
    renderMonthly();
    await screen.findByRole('dialog');
    tap(300);
    expect(within(story()).getByText('2 fewer than in October')).toBeTruthy();
  });

  test('shows the story in Spanish', async () => {
    respondWith(factsPayload());
    renderMonthly('es');
    await screen.findByRole('dialog', { name: 'Tu noviembre' });
    tap(300);
    expect(within(story()).getByText('+5 que en octubre')).toBeTruthy();
    expect(within(story()).getByText('Nunca pasaste más de 12 días sin escribir.')).toBeTruthy();
  });

  test('with no entries in the month there is no story, only an empty state', async () => {
    respondWith(factsPayload({ entryCount: 0, daysWritten: [], previousMonthCount: 3, longestGap: 0 }));
    renderMonthly();
    expect(await screen.findByText("You haven't written in November yet.")).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('after the count come the words, rhythm and topics slides, then the end', async () => {
    respondWith(fullFacts());
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('12,345')).toBeTruthy();
    expect(within(story()).getByText('words. About 31 book pages.')).toBeTruthy();
    expect(within(story()).getByText('Your longest entry was on November 5: 1,520 words.')).toBeTruthy();
    expect(within(story()).getByText('Reading your whole month would take 54 minutes.')).toBeTruthy();

    key('ArrowRight');
    expect(within(story()).getByRole('heading', { name: 'You write at night' })).toBeTruthy();
    expect(within(story()).getByText('3 of 6 entries, usually around 23:40.')).toBeTruthy();
    const bars = within(story()).getByLabelText('Entries by part of the day');
    expect([...bars.children].map((bar) => bar.textContent)).toEqual([
      '1Morning', '2Afternoon', '3Night', '0Early hours',
    ]);
    expect(within(story()).getByText('Monday is your day: 2 entries')).toBeTruthy();
    expect(within(story()).getByText('1 on the weekend')).toBeTruthy();

    key('ArrowRight');
    expect(within(story()).getByRole('heading', { name: 'Work' })).toBeTruthy();
    const topicBars = within(story()).getByLabelText('Entries by topic');
    expect([...topicBars.children].map((bar) => bar.textContent)).toEqual(['Work4', 'Running1']);
    expect(within(story()).getByText('«lluvia»')).toBeTruthy();

    key('ArrowRight');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('shows the words, rhythm and topics slides in Spanish', async () => {
    respondWith(fullFacts());
    renderMonthly('es');
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('12.345')).toBeTruthy();
    expect(within(story()).getByText('palabras. Unas 31 páginas de libro.')).toBeTruthy();
    expect(within(story()).getByText('Tu entrada más larga fue la del 5 de noviembre: 1.520 palabras.')).toBeTruthy();

    key('ArrowRight');
    expect(within(story()).getByRole('heading', { name: 'Escribes de noche' })).toBeTruthy();
    expect(within(story()).getByText('Lunes, tu día: 2 entradas')).toBeTruthy();
    expect(within(story()).getByText('Madrugada')).toBeTruthy();

    key('ArrowRight');
    expect(within(story()).getByRole('heading', { name: 'Trabajo' })).toBeTruthy();
    expect(within(story()).getByText('La palabra que más repetiste:')).toBeTruthy();
  });

  test('skips the slides whose facts are missing', async () => {
    const payload = fullFacts();
    delete payload.facts.rhythm;
    delete payload.facts.topics;
    delete payload.facts.repeatedWord;
    respondWith(payload);
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('12,345')).toBeTruthy();
    key('ArrowRight');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('without topic tags the topics slide still shows the repeated word', async () => {
    const payload = fullFacts();
    delete payload.facts.topics;
    respondWith(payload);
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('«lluvia»')).toBeTruthy();
    expect(within(story()).queryByLabelText('Entries by topic')).toBeNull();
  });

  test('before the first story, asks for the not-therapy acknowledgement and saves it on the server', async () => {
    respondWith(factsPayload(), { acknowledged: false });
    renderMonthly();
    const notice = await screen.findByRole('dialog', { name: 'Before your first monthly reflection' });
    expect(screen.queryByRole('dialog', { name: 'Your November' })).toBeNull();

    fireEvent.click(within(notice).getByRole('button', { name: 'Got it' }));

    await screen.findByRole('dialog', { name: 'Your November' });
    expect(screen.queryByRole('dialog', { name: 'Before your first monthly reflection' })).toBeNull();
    expect(ackRequests()).toHaveLength(1);
  });

  test('shows the acknowledgement in Spanish with an "Entendido" button', async () => {
    respondWith(factsPayload(), { acknowledged: false });
    renderMonthly('es');
    const notice = await screen.findByRole('dialog', { name: 'Antes de tu primera reflexión mensual' });
    expect(within(notice).getByText(/024/)).toBeTruthy();
    fireEvent.click(within(notice).getByRole('button', { name: 'Entendido' }));
    await screen.findByRole('dialog', { name: 'Tu noviembre' });
  });

  test('once acknowledged, the story opens directly and nothing is sent', async () => {
    respondWith(factsPayload(), { acknowledged: true });
    renderMonthly();
    await screen.findByRole('dialog', { name: 'Your November' });
    expect(screen.queryByRole('dialog', { name: 'Before your first monthly reflection' })).toBeNull();
    expect(ackRequests()).toHaveLength(0);
  });

  test('if saving the acknowledgement fails, the story stays closed and the user can retry', async () => {
    respondWith(factsPayload(), { acknowledged: false, acknowledgeFails: true });
    renderMonthly();
    const notice = await screen.findByRole('dialog', { name: 'Before your first monthly reflection' });
    fireEvent.click(within(notice).getByRole('button', { name: 'Got it' }));

    expect(await within(notice).findByText('Could not save. Try again.')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Your November' })).toBeNull();
    expect(within(notice).getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  test('replaying before acknowledging still asks for the acknowledgement first', async () => {
    respondWith(factsPayload(), { acknowledged: false });
    renderMonthly();
    await screen.findByRole('dialog', { name: 'Before your first monthly reflection' });
    fireEvent.click(screen.getByRole('button', { name: /Watch your November as a story/ }));
    expect(screen.queryByRole('dialog', { name: 'Your November' })).toBeNull();
  });

  test('with no entries there is no acknowledgement either', async () => {
    respondWith(factsPayload({ entryCount: 0, daysWritten: [], previousMonthCount: 0, longestGap: 0 }), { acknowledged: false });
    renderMonthly();
    expect(await screen.findByText("You haven't written in November yet.")).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the end slide carries the not-therapy notice', async () => {
    respondWith(factsPayload());
    renderMonthly('es');
    await screen.findByRole('dialog');
    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('Así fue tu noviembre')).toBeTruthy();
    expect(within(story()).getByText(/No es terapia ni la sustituye/)).toBeTruthy();
  });

  test('shows an error when the facts cannot be loaded', async () => {
    apiFetch.mockResolvedValue({ ok: false, json: async () => ({}) });
    renderMonthly();
    expect(await screen.findByText('Could not load your monthly reflection.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
