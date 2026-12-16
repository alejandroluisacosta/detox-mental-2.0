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
vi.mock('../../Context/JournalTopicsContext.jsx', () => ({
  useJournalTopics: () => ({
    customTopics: [],
    allTopics: ['work', 'interpersonal', 'reflection', 'wisdom', 'worries', 'meditations', 'private'],
    status: 'ready',
  }),
}));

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
const CURRENT_PATH = '/auth/me/monthly-reflections/current';
const ACK_PATH = '/auth/me/monthly-reflections/acknowledgement';
const ENTRIES_PATH = '/auth/me/journal-entries';

const currentPayload = (overrides = {}) => ({
  month: '2026-11',
  timezone: 'Europe/Madrid',
  availability: { canGenerate: false, reason: 'not_enough_entries' },
  quota: { limit: 2, used: 0, remaining: 2 },
  entryCount: 6,
  minEntries: 2,
  reflection: null,
  ...overrides,
});

const reflection = (overrides = {}) => ({
  month: '2026-11',
  locale: 'en',
  opening: 'You wrote six times, and kept coming back to work.',
  body: 'The first weeks were about the new project.\n\nThe last ones were about rest.',
  entryCount: 6,
  entryDays: [1, 3, 3, 7, 20, 30],
  topics: [{ topic: 'work', count: 4 }, { topic: 'reflection', count: 1 }],
  patterns: [
    { title: 'Bracing for the worst', detail: 'Before meetings you prepare for disaster.', entryCount: 3, entryPositions: [0, 1, 3] },
    { title: 'Rest has to be earned', detail: 'Weekends come with guilt.', entryCount: 2, entryPositions: [4, 5] },
  ],
  generatedAt: '2026-11-26T12:00:00.000Z',
  ...overrides,
});

const json = (payload, ok = true, status = ok ? 200 : 500) => ({ ok, status, json: async () => payload });

/**
 * Routes requests the way the backend does: facts, the current reflection
 * (which carries the acknowledgement state), its generation, and the
 * per-user acknowledgement that a POST sets.
 * `generate` answers the POST: a payload, or a function returning a promise
 * the test controls.
 */
const routeApi = ({
  facts = factsPayload(),
  current = currentPayload(),
  generate,
  acknowledged = true,
  acknowledgeFails = false,
  routes = {},
  saveEntry = (body) => json({ entry: { id: 'new-entry', ...body } }, true, 201),
} = {}) => {
  let serverAcknowledged = acknowledged;
  apiFetch.mockImplementation(async (path, options = {}) => {
    const method = options.method ?? 'GET';
    if (routes[path]) return routes[path](options);
    if (path === FACTS_PATH) return json(facts);
    if (path === CURRENT_PATH && method === 'POST') {
      return typeof generate === 'function' ? generate() : json(generate, true, 201);
    }
    if (path === CURRENT_PATH) return json({ ...current, acknowledged: serverAcknowledged });
    if (path === ACK_PATH && method === 'POST') {
      if (acknowledgeFails) return json({ message: 'down' }, false);
      serverAcknowledged = true;
      return json({ acknowledged: true });
    }
    if (path === ENTRIES_PATH && method === 'POST') return saveEntry(options.body);
    throw new Error(`unexpected request ${method} ${path}`);
  });
};

const respondWith = (facts, options) => routeApi({ facts, ...options });
const generatePosts = () =>
  apiFetch.mock.calls.filter(([path, options]) => path === CURRENT_PATH && options?.method === 'POST');
const entryPosts = () =>
  apiFetch.mock.calls.filter(([path, options]) => path === ENTRIES_PATH && options?.method === 'POST');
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

  test('a diagonal swipe that moves more than 12px vertically does not navigate; a flat one does', async () => {
    respondWith(factsPayload());
    renderMonthly();
    await screen.findByRole('dialog');

    swipe(300, 250, { fromY: 400, toY: 430 });
    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();

    swipe(300, 250, { fromY: 400, toY: 405 });
    expect(within(story()).getByText('times you sat down to write')).toBeTruthy();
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

describe('JournalMonthly reflection', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
  });

  afterEach(() => cleanup());

  const available = { availability: { canGenerate: true, reason: null } };

  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  const generated = (overrides) =>
    currentPayload({
      availability: { canGenerate: true, reason: null },
      quota: { limit: 2, used: 1, remaining: 1 },
      reflection: reflection(overrides),
    });

  const BRIDGE = 'Now, what lies between the lines';

  test('opening Monthly starts the generation and shows the fact slides straight away', async () => {
    const pending = deferred();
    routeApi({ current: currentPayload(available), generate: () => pending.promise });
    renderMonthly();

    await screen.findByRole('dialog', { name: 'Your November' });
    await waitFor(() => expect(generatePosts()).toHaveLength(1));
    tap(300);
    expect(within(story()).getByText('times you sat down to write')).toBeTruthy();
  });

  test('the bridge holds the story until the reflection is ready, then moves on by itself', async () => {
    const pending = deferred();
    routeApi({ current: currentPayload(available), generate: () => pending.promise });
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText(BRIDGE)).toBeTruthy();
    key('ArrowRight');
    tap(300);
    expect(within(story()).getByText(BRIDGE)).toBeTruthy();

    pending.resolve({ ok: true, status: 201, json: async () => generated() });

    expect(await within(story()).findByText('Bracing for the worst', {}, { timeout: 2000 })).toBeTruthy();
  });

  test('nothing is generated until the not-therapy notice is acknowledged', async () => {
    routeApi({ current: currentPayload(available), generate: generated(), acknowledged: false });
    renderMonthly();
    const confirm = await screen.findByRole('button', { name: 'Got it' });
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(CURRENT_PATH));
    expect(generatePosts()).toHaveLength(0);

    fireEvent.click(confirm);

    await waitFor(() => expect(generatePosts()).toHaveLength(1));
    expect(await screen.findByText('You have 1 of 2 left this month')).toBeTruthy();
  });

  test('pattern slides show their index, detail, a dot per entry and the server count', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');

    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText(BRIDGE)).toBeTruthy();
    key('ArrowRight');

    expect(within(story()).getByText('Bracing for the worst')).toBeTruthy();
    expect(within(story()).getByText('Before meetings you prepare for disaster.')).toBeTruthy();
    expect(within(story()).getByText('1 of 2')).toBeTruthy();
    expect(within(story()).getByText('In 3 of your 6 entries')).toBeTruthy();
    const strip = within(story()).getByLabelText('In 3 of your 6 entries');
    const dots = [...strip.querySelectorAll('i')].map((dot) => dot.className.includes('--on'));
    expect(dots).toEqual([true, true, false, true, false, false]);

    key('ArrowRight');
    expect(within(story()).getByText('Rest has to be earned')).toBeTruthy();
    expect(within(story()).getByText('2 of 2')).toBeTruthy();
  });

  test('a stored reflection is shown without generating again', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');
    await screen.findByText('You have 1 of 2 left this month');
    expect(generatePosts()).toHaveLength(0);
  });

  test('the letter scrolls: a tap in the middle stays, the outer edge moves on', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 5; i += 1) key('ArrowRight');

    const opening = within(story()).getByText('You wrote six times, and kept coming back to work.');
    expect(within(story()).getByText('The last ones were about rest.')).toBeTruthy();

    fireEvent.pointerDown(opening, { clientX: 200, clientY: 400 });
    fireEvent.pointerUp(opening, { clientX: 200, clientY: 400 });
    expect(within(story()).getByText('The last ones were about rest.')).toBeTruthy();

    fireEvent.pointerDown(opening, { clientX: 380, clientY: 400 });
    fireEvent.pointerUp(opening, { clientX: 380, clientY: 400 });
    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('a horizontal swipe on the letter moves on', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 5; i += 1) key('ArrowRight');
    const opening = within(story()).getByText('You wrote six times, and kept coming back to work.');

    fireEvent.pointerDown(opening, { clientX: 300, clientY: 400 });
    fireEvent.pointerUp(opening, { clientX: 150, clientY: 400 });

    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('the end slide opens the page, which holds the same reflection', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 6; i += 1) key('ArrowRight');

    fireEvent.click(within(story()).getByRole('button', { name: 'See everything on one page' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const patterns = screen.getByRole('list', { name: 'Recurring patterns' });
    expect(within(patterns).getByText('Bracing for the worst')).toBeTruthy();
    expect(within(patterns).getByText('3 of 6 entries')).toBeTruthy();
    expect(screen.getByText('You wrote six times, and kept coming back to work.')).toBeTruthy();
    expect(screen.getByText('6 entries in 3 weeks')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Topics of the month' }).textContent).toContain('Work');

    const timeline = screen.getByRole('list', { name: 'Your month, week by week' });
    const weeks = within(timeline).getAllByRole('listitem').map((week) => week.textContent);
    expect(weeks[0]).toContain('4 entries');
    expect(weeks[0]).toContain('Bracing for the worst');
    expect(weeks[1]).toContain('No entries');
    expect(weeks[3]).toContain('Rest has to be earned');

    expect(screen.queryByText('The last ones were about rest.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Read the full reflection' }));
    expect(screen.getByText('The last ones were about rest.')).toBeTruthy();
    expect(
      screen.getByText('Detox Mental is a self-reflection tool. It is not therapy and does not replace it.'),
    ).toBeTruthy();
  });

  test('the replay button plays the story again from the cover', async () => {
    routeApi({ current: generated() });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 3; i += 1) key('ArrowRight');
    fireEvent.click(within(story()).getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: /Watch your November as a story/ }));

    expect(within(story()).getByText('A mirror of what you wrote this month.')).toBeTruthy();
  });

  test('shows the quota line and a New dot on Monthly while a reflection waits to be opened', async () => {
    routeApi({ current: currentPayload(available), generate: () => new Promise(() => {}) });
    renderMonthly('es');
    await screen.findByRole('dialog');
    const toggle = screen.getByRole('navigation', { name: 'Periodo de la reflexión' });
    expect(within(toggle).getByRole('link', { name: /Mensual/ }).textContent).toContain('Nueva');
    expect(screen.getByText('Te quedan 2 de 2 este mes')).toBeTruthy();
  });

  test('once generated, the quota line counts it and the dot is gone', async () => {
    routeApi({ current: currentPayload(available), generate: generated() });
    renderMonthly();
    expect(await screen.findByText('You have 1 of 2 left this month')).toBeTruthy();
    const toggle = screen.getByRole('navigation', { name: 'Reflection period' });
    expect(within(toggle).getByRole('link', { name: /Monthly/ }).textContent).not.toContain('New');
  });

  test('with fewer than 2 entries nothing is generated and the page says why', async () => {
    routeApi({
      facts: factsPayload({ entryCount: 1, daysWritten: [9] }),
      current: currentPayload({ entryCount: 1 }),
    });
    renderMonthly();
    expect(await screen.findByText('Your monthly reflection needs at least 2 entries this month.')).toBeTruthy();
    expect(generatePosts()).toHaveLength(0);
    key('ArrowRight');
    key('ArrowRight');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('when the generation fails the bridge lets the story finish and the page shows the error', async () => {
    routeApi({
      current: currentPayload(available),
      generate: () => json({ message: 'Your monthly reflection took too long to write.' }, false, 504),
    });
    renderMonthly();
    await screen.findByRole('dialog');
    key('ArrowRight');
    key('ArrowRight');
    expect(await within(story()).findByText('Your reflection could not be written this time.')).toBeTruthy();
    key('ArrowRight');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
    key('Escape');
    expect(screen.getByText('Your monthly reflection took too long to write.')).toBeTruthy();
  });

  test('regenerating sends the generate request and reopens the story with the new reflection', async () => {
    routeApi({
      current: generated(),
      generate: currentPayload({
        availability: { canGenerate: false, reason: 'quota_exhausted' },
        quota: { limit: 2, used: 2, remaining: 0 },
        reflection: reflection({ opening: 'A second take on your month.' }),
      }),
    });
    renderMonthly();
    await screen.findByRole('dialog');
    key('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate (1 left)' }));

    await screen.findByRole('dialog', { name: 'Your November' });
    expect(generatePosts()).toHaveLength(1);
    expect(screen.getAllByText('A second take on your month.').length).toBeGreaterThan(0);
    expect(screen.queryByText('You wrote six times, and kept coming back to work.')).toBeNull();
    key('Escape');
    expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull();
  });

  test('the regenerate button is in Spanish for Spanish users', async () => {
    routeApi({ current: generated() });
    renderMonthly('es');
    await screen.findByRole('dialog');
    key('Escape');
    expect(screen.getByRole('button', { name: 'Regenerar (te queda 1)' })).toBeTruthy();
  });

  test('with no generations left there is no regenerate button', async () => {
    routeApi({
      current: currentPayload({
        availability: { canGenerate: false, reason: 'quota_exhausted' },
        quota: { limit: 2, used: 2, remaining: 0 },
        reflection: reflection(),
      }),
    });
    renderMonthly();
    await screen.findByRole('dialog');
    key('Escape');
    expect(screen.getByText('You wrote six times, and kept coming back to work.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull();
  });

  test('a failed regeneration keeps the stored reflection and says it failed', async () => {
    routeApi({
      current: generated(),
      generate: () => json({ message: 'The model is down.' }, false, 502),
    });
    renderMonthly();
    await screen.findByRole('dialog');
    key('Escape');

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate (1 left)' }));

    expect(await screen.findByText('The model is down.')).toBeTruthy();
    expect(screen.getByText('You wrote six times, and kept coming back to work.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  describe('when the reflection carries the Concern Flag', () => {
    const flagged = () =>
      currentPayload({
        availability: { canGenerate: true, reason: null },
        quota: { limit: 2, used: 1, remaining: 1 },
        reflection: {
          month: '2026-11',
          locale: 'en',
          concern: true,
          generatedAt: '2026-11-26T12:00:00.000Z',
        },
      });

    // Let every pending request and state update settle.
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    test('in English, no story opens: one calm screen points to findahelpline.com', async () => {
      routeApi({ current: flagged() });
      renderMonthly('en');

      const screenRegion = await screen.findByRole('region', { name: 'This month has been very hard' });
      await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(FACTS_PATH));
      await settle();

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: /as a story/ })).toBeNull();
      const helpline = within(screenRegion).getByRole('link', { name: /findahelpline\.com/ });
      expect(helpline.getAttribute('href')).toBe('https://findahelpline.com');
      expect(within(screenRegion).queryByText(/024|112/)).toBeNull();
      expect(within(screenRegion).getByText(/It is not therapy/)).toBeTruthy();
      expect(generatePosts()).toHaveLength(0);
    });

    test('there is no regenerate button, even with generations left', async () => {
      routeApi({ current: flagged() });
      renderMonthly('en');

      await screen.findByRole('region', { name: 'This month has been very hard' });
      await settle();

      expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull();
    });

    test('in Spanish, the calm screen offers 024 (free, 24h) and 112', async () => {
      routeApi({ current: { ...flagged(), reflection: { ...flagged().reflection, locale: 'es' } } });
      renderMonthly('es');

      const screenRegion = await screen.findByRole('region', { name: /Este mes ha sido muy difícil/ });
      await settle();

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: /en historias/ })).toBeNull();
      const call024 = within(screenRegion).getByRole('link', { name: /024/ });
      expect(call024.getAttribute('href')).toBe('tel:024');
      expect(within(screenRegion).getByText(/Gratuita, 24 horas/)).toBeTruthy();
      expect(within(screenRegion).getByRole('link', { name: /112/ }).getAttribute('href')).toBe('tel:112');
      expect(within(screenRegion).queryByText(/findahelpline/)).toBeNull();
      expect(within(screenRegion).getByText(/No es terapia/)).toBeTruthy();
    });

    test('a generation that comes back flagged closes the fact slides and shows only the calm screen', async () => {
      const pending = deferred();
      routeApi({ current: currentPayload(available), generate: () => pending.promise });
      renderMonthly('en');
      await screen.findByRole('dialog');

      pending.resolve({ ok: true, status: 201, json: async () => flagged() });

      await screen.findByRole('region', { name: 'This month has been very hard' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: /as a story/ })).toBeNull();
    });
  });
});

describe('JournalMonthly Socratic Question', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
  });

  afterEach(() => cleanup());

  const QUESTION = 'When you brace for the worst, what are you really protecting?';

  const withQuestion = (socraticQuestion = QUESTION) =>
    currentPayload({
      availability: { canGenerate: true, reason: null },
      quota: { limit: 2, used: 1, remaining: 1 },
      reflection: reflection({ socraticQuestion }),
    });

  const storyDialog = () => screen.getByRole('dialog', { name: 'Your November' });
  // cover → count → bridge → 2 patterns → letter → Socrates
  const toSocrates = () => {
    for (let i = 0; i < 6; i += 1) key('ArrowRight');
  };

  test('after the letter comes the Socrates slide with his portrait, the question and a write button', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();

    expect(within(story()).getByText("Socrates' question")).toBeTruthy();
    expect(within(story()).getByText(QUESTION)).toBeTruthy();
    expect(within(story()).getByRole('img', { name: 'Socrates' }).getAttribute('src')).toBe('/images/socrates.webp');
    expect(within(story()).getByRole('button', { name: 'Write about this' })).toBeTruthy();
    key('ArrowRight');
    expect(within(story()).getByText('This was your November')).toBeTruthy();
  });

  test('without a Socratic Question there is no Socrates slide', async () => {
    routeApi({ current: withQuestion(null) });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();

    expect(within(story()).getByText('This was your November')).toBeTruthy();
    expect(screen.queryByText("Socrates' question")).toBeNull();
  });

  test('writing about the question saves an entry with the question, the text and the topic, then returns to the slide', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();

    fireEvent.click(within(story()).getByRole('button', { name: 'Write about this' }));
    const composer = screen.getByRole('dialog', { name: QUESTION });
    const textarea = within(composer).getByRole('textbox');
    expect(textarea.value).toBe('I think that…');
    expect(within(composer).getByText('Reflection')).toBeTruthy();

    // Typing (spaces and arrows included) stays in the composer, not the story.
    fireEvent.keyDown(textarea, { key: ' ' });
    fireEvent.keyDown(textarea, { key: 'ArrowRight' });
    fireEvent.change(textarea, { target: { value: 'I think that I protect my calm.' } });
    fireEvent.click(within(composer).getByRole('button', { name: 'Save entry' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull());
    expect(entryPosts()).toHaveLength(1);
    expect(entryPosts()[0][1].body).toEqual({
      content: 'I think that I protect my calm.',
      topics: ['reflection'],
      prompt: QUESTION,
    });
    expect(within(storyDialog()).getByText("Socrates' question")).toBeTruthy();
    expect(within(storyDialog()).getByText(QUESTION)).toBeTruthy();
  });

  test('the starter text can be removed, and an empty composer cannot be saved', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();
    fireEvent.click(within(story()).getByRole('button', { name: 'Write about this' }));
    const composer = screen.getByRole('dialog', { name: QUESTION });

    fireEvent.change(within(composer).getByRole('textbox'), { target: { value: '   ' } });
    fireEvent.click(within(composer).getByRole('button', { name: 'Save entry' }));

    expect(entryPosts()).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: QUESTION })).toBeTruthy();
  });

  test('the topic can be changed before saving', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();
    fireEvent.click(within(story()).getByRole('button', { name: 'Write about this' }));

    fireEvent.click(screen.getByRole('button', { name: 'Change topics' }));
    const picker = screen.getByRole('dialog', { name: 'Edit topics' });
    fireEvent.click(within(picker).getByRole('button', { name: 'Reflection' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Work' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Wisdom' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'SAVE' }));
    expect(screen.queryByRole('dialog', { name: 'Edit topics' })).toBeNull();

    const composer = screen.getByRole('dialog', { name: QUESTION });
    fireEvent.click(within(composer).getByRole('button', { name: 'Save entry' }));

    await waitFor(() => expect(entryPosts()).toHaveLength(1));
    expect(entryPosts()[0][1].body).toEqual({
      content: 'I think that…',
      topics: ['work', 'wisdom'],
      prompt: QUESTION,
    });
  });

  test('if saving fails the composer stays open with the text and the server message', async () => {
    routeApi({
      current: withQuestion(),
      saveEntry: () => json({ message: 'Could not save the entry.' }, false, 500),
    });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();
    fireEvent.click(within(story()).getByRole('button', { name: 'Write about this' }));
    const composer = screen.getByRole('dialog', { name: QUESTION });
    fireEvent.change(within(composer).getByRole('textbox'), { target: { value: 'Keep this text.' } });

    fireEvent.click(within(composer).getByRole('button', { name: 'Save entry' }));

    expect(await within(composer).findByText('Could not save the entry.')).toBeTruthy();
    expect(within(composer).getByRole('textbox').value).toBe('Keep this text.');
  });

  test('going back from the composer returns to the same slide without saving', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    toSocrates();
    fireEvent.click(within(story()).getByRole('button', { name: 'Write about this' }));

    fireEvent.click(screen.getByRole('button', { name: 'Back to the story' }));

    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    expect(within(storyDialog()).getByText("Socrates' question")).toBeTruthy();
    expect(entryPosts()).toHaveLength(0);
  });

  test('shows the Socrates slide and the composer in Spanish', async () => {
    routeApi({ current: withQuestion('¿Qué intentas proteger?') });
    renderMonthly('es');
    await screen.findByRole('dialog');
    toSocrates();

    expect(within(story()).getByText('La pregunta de Sócrates')).toBeTruthy();
    fireEvent.click(within(story()).getByRole('button', { name: 'Escribir sobre esto' }));
    const composer = screen.getByRole('dialog', { name: '¿Qué intentas proteger?' });
    expect(within(composer).getByRole('textbox').value).toBe('Pienso que…');
    expect(within(composer).getByText('Reflexión')).toBeTruthy();
  });

  test('the page shows the Socrates pull-quote, and writing from it saves the answer there', async () => {
    routeApi({ current: withQuestion() });
    renderMonthly();
    await screen.findByRole('dialog');
    key('Escape');

    const quote = screen.getByRole('region', { name: "Socrates' question" });
    expect(within(quote).getByText(QUESTION)).toBeTruthy();
    fireEvent.click(within(quote).getByRole('button', { name: 'Write about this' }));
    const composer = screen.getByRole('dialog', { name: QUESTION });
    fireEvent.change(within(composer).getByRole('textbox'), { target: { value: 'I think that it matters.' } });
    fireEvent.click(within(composer).getByRole('button', { name: 'Save entry' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull());
    expect(entryPosts()[0][1].body).toEqual({
      content: 'I think that it matters.',
      topics: ['reflection'],
      prompt: QUESTION,
    });
    expect(screen.queryByRole('dialog', { name: 'Your November' })).toBeNull();
  });
});

describe('JournalMonthly highlights, Goals and Compass suggestions', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, status: 'ready' });
  });

  afterEach(() => {
    cleanup();
    delete Element.prototype.scrollIntoView;
  });

  const highlights = [
    {
      entryId: 'e-4',
      date: '2026-11-07',
      quote: 'I said no to the extra project.',
      reason: 'pattern',
      why: 'The first time you put a limit on work.',
    },
    {
      entryId: null,
      date: '2026-11-20',
      quote: 'The river was loud today.',
      reason: 'standout',
      why: 'A quiet moment for yourself.',
    },
  ];

  const goals = [
    { goal: 'Say no more often.', status: 'advanced', line: 'You said no twice.', evidence: 'I said no to the extra project.' },
    { goal: 'Run a half marathon.', status: 'no_news', line: 'Running did not come up.', evidence: null },
  ];

  const suggestions = [
    { id: 's1', action: 'add', kind: 'memory', content: 'Says no at work now.', targetItemId: null, targetContent: null },
    { id: 's2', action: 'add', kind: 'goal', content: 'Rest on Sundays.', targetItemId: null, targetContent: null },
  ];

  const withEverything = (overrides = {}) =>
    currentPayload({
      quota: { limit: 2, used: 1, remaining: 1 },
      reflection: reflection({ highlights, goals }),
      compassSuggestions: suggestions,
      ...overrides,
    });

  // cover, count, bridge, 2 patterns: the 5th move lands on the first highlight.
  const toFirstHighlight = () => {
    for (let i = 0; i < 5; i += 1) key('ArrowRight');
  };

  test('highlight slides show the quote, the date, why it stood out and a link to the entry while it exists', async () => {
    routeApi({ current: withEverything() });
    renderMonthly();
    await screen.findByRole('dialog');
    toFirstHighlight();

    expect(within(story()).getByText('I said no to the extra project.')).toBeTruthy();
    expect(within(story()).getByText('November 7')).toBeTruthy();
    expect(within(story()).getByText('The first time you put a limit on work.')).toBeTruthy();
    expect(
      within(story()).getByRole('link', { name: 'Read the full entry' }).getAttribute('href'),
    ).toBe('/journal/history#entry-e-4');

    key('ArrowRight');
    expect(within(story()).getByText('The river was loud today.')).toBeTruthy();
    expect(within(story()).getByText('November 20')).toBeTruthy();
    expect(within(story()).queryByRole('link', { name: 'Read the full entry' })).toBeNull();

    key('ArrowRight');
    expect(within(story()).getByText('You wrote six times, and kept coming back to work.')).toBeTruthy();
  });

  test('after the letter, the Goals slide shows each Goal with its status and the suggestions waiting at the end', async () => {
    routeApi({ current: withEverything() });
    renderMonthly();
    await screen.findByRole('dialog');
    toFirstHighlight();
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');

    const cards = within(story()).getAllByRole('listitem').map((card) => card.textContent);
    expect(cards[0]).toContain('Say no more often.');
    expect(cards[0]).toContain('Moved forward');
    expect(cards[0]).toContain('You said no twice.');
    expect(cards[0]).toContain('I said no to the extra project.');
    expect(cards[1]).toContain('Run a half marathon.');
    expect(cards[1]).toContain('No news');
    expect(within(story()).getByText('✦ 2 suggestions for your Compass at the end')).toBeTruthy();
  });

  test('shows the Goals slide, highlight link and end button in Spanish', async () => {
    routeApi({ current: withEverything() });
    renderMonthly('es');
    await screen.findByRole('dialog');
    toFirstHighlight();
    expect(within(story()).getByRole('link', { name: 'Leer la entrada completa' })).toBeTruthy();
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');

    expect(within(story()).getByText('Avanzó')).toBeTruthy();
    expect(within(story()).getByText('Sin noticias')).toBeTruthy();
    expect(within(story()).getByText('✦ 2 sugerencias para tu Brújula al final')).toBeTruthy();
    key('ArrowRight');
    expect(
      within(story()).getByRole('button', { name: 'Revisar sugerencias de la Brújula (2)' }),
    ).toBeTruthy();
  });

  test('without highlights, Goals or suggestions those slides and the end button are left out', async () => {
    routeApi({ current: withEverything({ reflection: reflection({ highlights: [], goals: [] }), compassSuggestions: [] }) });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 6; i += 1) key('ArrowRight');

    expect(within(story()).getByText('This was your November')).toBeTruthy();
    expect(within(story()).queryByRole('button', { name: /Review Compass suggestions/ })).toBeNull();
  });

  test('the end-slide button closes the story and scrolls to the suggestions on the page', async () => {
    const scrolled = [];
    // jsdom has no scrollIntoView; record which element is brought into view.
    Element.prototype.scrollIntoView = function record() {
      scrolled.push(this);
    };
    routeApi({ current: withEverything() });
    renderMonthly();
    await screen.findByRole('dialog');
    for (let i = 0; i < 9; i += 1) key('ArrowRight');

    fireEvent.click(within(story()).getByRole('button', { name: 'Review Compass suggestions (2)' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect(scrolled[0].id).toBe('monthly-compass-suggestions');
    expect(within(scrolled[0]).getByText('Says no at work now.')).toBeTruthy();
  });

  test('the page holds the highlights, the Goals and the suggestions, which can be accepted and dismissed', async () => {
    routeApi({
      current: withEverything(),
      routes: {
        '/auth/me/compass/suggestions/s1/accept': () => json({ item: { id: 'i1', kind: 'memory', content: 'Says no at work now.' } }),
        '/auth/me/compass/suggestions/s2/dismiss': () => ({ ok: true, status: 204, json: async () => ({}) }),
      },
    });
    renderMonthly();
    await screen.findByRole('dialog');
    key('Escape');

    const highlightList = screen.getByRole('list', { name: 'Highlighted entries' });
    expect(within(highlightList).getByText('I said no to the extra project.')).toBeTruthy();
    expect(within(highlightList).getAllByRole('link', { name: 'Read the full entry' })).toHaveLength(1);
    const goalList = screen.getByRole('list', { name: 'Your Goals this month' });
    expect(within(goalList).getByText('Moved forward')).toBeTruthy();
    expect(within(goalList).getByText('Running did not come up.')).toBeTruthy();

    const section = document.getElementById('monthly-compass-suggestions');
    const cards = within(section).getAllByRole('listitem');
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Accept' }));
    expect(await within(section).findByText('Added to your Compass')).toBeTruthy();
    fireEvent.click(within(cards[1]).getByRole('button', { name: 'Dismiss' }));
    expect(await within(section).findByText(/^Dismissed\./)).toBeTruthy();

    const sent = apiFetch.mock.calls
      .filter(([path]) => path.startsWith('/auth/me/compass/'))
      .map(([path, options]) => [path, options?.method]);
    expect(sent).toEqual([
      ['/auth/me/compass/suggestions/s1/accept', 'POST'],
      ['/auth/me/compass/suggestions/s2/dismiss', 'POST'],
    ]);

    fireEvent.click(screen.getByRole('button', { name: /Watch your November as a story/ }));
    for (let i = 0; i < 9; i += 1) key('ArrowRight');
    expect(within(story()).queryByRole('button', { name: /Review Compass suggestions/ })).toBeNull();
  });
});
