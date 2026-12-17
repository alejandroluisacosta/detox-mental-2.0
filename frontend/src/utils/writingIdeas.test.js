import { describe, expect, test } from 'vitest';
import { writingIdeaAge } from './writingIdeas.js';

describe('writingIdeaAge', () => {
  const NOW = new Date('2026-12-17T12:00:00.000Z');
  const ago = (ms) => writingIdeaAge(new Date(NOW.getTime() - ms).toISOString(), NOW);
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;

  test('buckets an idea by whole days, then whole weeks', () => {
    expect(ago(0)).toEqual({ key: 'writingIdeas.ageNow' });
    expect(ago(23 * HOUR)).toEqual({ key: 'writingIdeas.ageNow' });
    expect(ago(DAY)).toEqual({ key: 'writingIdeas.ageYesterday' });
    expect(ago(2 * DAY)).toEqual({ key: 'writingIdeas.ageDays', count: 2 });
    expect(ago(6 * DAY + 23 * HOUR)).toEqual({ key: 'writingIdeas.ageDays', count: 6 });
    expect(ago(7 * DAY)).toEqual({ key: 'writingIdeas.ageWeek' });
    expect(ago(13 * DAY)).toEqual({ key: 'writingIdeas.ageWeek' });
    expect(ago(14 * DAY)).toEqual({ key: 'writingIdeas.ageWeeks', count: 2 });
  });

  test('a clock running behind the server still reads as now', () => {
    expect(ago(-5 * 60 * 1000)).toEqual({ key: 'writingIdeas.ageNow' });
  });
});
