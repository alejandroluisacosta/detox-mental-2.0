import { normalizeLlmOutput } from '../onboarding/parsers/normalizeLlmOutput.js';
import { extractJsonObject } from '../journalSummaries/parseSummaryOutput.js';

/** A Recurring Pattern must appear in at least this many real entries. */
export const MIN_PATTERN_ENTRIES = 2;

/**
 * The Socratic Question is saved as a Write-composer entry's prompt, so it
 * must fit that field (MAX_PROMPT_CHARS in the journal entries controller).
 */
export const MAX_SOCRATIC_QUESTION_CHARS = 500;

const asNonEmptyString = (value) => {
  if (typeof value !== 'string') return null;
  const normalized = normalizeLlmOutput(value);
  return normalized.length > 0 ? normalized : null;
};

/** "E3" → 2 when the month has at least 3 entries; anything else → null. */
const entryIndexFromLabel = (label, entryCount) => {
  if (typeof label !== 'string') return null;
  const match = label.trim().match(/^E(\d+)$/i);
  if (!match) return null;
  const index = Number(match[1]) - 1;
  return index >= 0 && index < entryCount ? index : null;
};

const parsePattern = (pattern, entryCount) => {
  if (!pattern || typeof pattern !== 'object') return null;
  const title = asNonEmptyString(pattern.title);
  const detail = asNonEmptyString(pattern.detail);
  if (!title || !detail || !Array.isArray(pattern.entries)) return null;
  const indexes = [...new Set(
    pattern.entries
      .map((label) => entryIndexFromLabel(label, entryCount))
      .filter((index) => index !== null),
  )].sort((a, b) => a - b);
  if (indexes.length < MIN_PATTERN_ENTRIES) return null;
  return { title, detail, entryIndexes: indexes };
};

/** At most this many Highlighted Entries per reflection. */
export const MAX_HIGHLIGHTS = 3;

const HIGHLIGHT_REASONS = ['pattern', 'standout'];
const GOAL_STATUSES = ['advanced', 'no_news'];

/** Entries the model flagged as crisis entries: never highlighted. */
const crisisIndexes = (labels, entryCount) =>
  new Set(
    (Array.isArray(labels) ? labels : [])
      .map((label) => entryIndexFromLabel(label, entryCount))
      .filter((index) => index !== null),
  );

/**
 * Up to MAX_HIGHLIGHTS highlights on real, distinct, non-crisis entries.
 * Anything malformed is dropped, never thrown.
 */
const parseHighlights = (raw, entryCount, crisis) => {
  if (!Array.isArray(raw)) return [];
  const used = new Set();
  const highlights = [];
  for (const item of raw) {
    if (highlights.length >= MAX_HIGHLIGHTS) break;
    if (!item || typeof item !== 'object') continue;
    const entryIndex = entryIndexFromLabel(item.entry, entryCount);
    const quote = asNonEmptyString(item.quote);
    const why = asNonEmptyString(item.why);
    if (entryIndex === null || crisis.has(entryIndex) || used.has(entryIndex)) continue;
    if (!quote || !why || !HIGHLIGHT_REASONS.includes(item.reason)) continue;
    used.add(entryIndex);
    highlights.push({ entryIndex, quote, reason: item.reason, why });
  }
  return highlights;
};

/** Progress for Goals the user really has (`goalLabels`, e.g. G1…G3), once each. */
const parseGoals = (raw, goalLabels) => {
  if (!Array.isArray(raw)) return [];
  const known = new Set([...goalLabels].map((label) => label.toUpperCase()));
  const seen = new Set();
  const goals = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || typeof item.goal !== 'string') continue;
    const label = item.goal.trim().toUpperCase();
    const line = asNonEmptyString(item.line);
    if (!known.has(label) || seen.has(label)) continue;
    if (!line || !GOAL_STATUSES.includes(item.status)) continue;
    seen.add(label);
    goals.push({ label, status: item.status, line, evidence: asNonEmptyString(item.evidence) });
  }
  return goals;
};

/**
 * Validate call 1's JSON against the month's `entryCount` entries (E1…En).
 * Unknown entry labels are dropped, and so is a pattern left with fewer than
 * two entries. Highlights must point at a real entry the model did not list
 * in `crisisEntries`; Goal progress must name one of `goalLabels`.
 * A Concern Flag (`concern: true`, strictly) short-circuits everything else:
 * the value is `{ concern: true }` and no other key is read.
 * @returns {{ ok: true, value } | { ok: false, error: string }}
 */
export const parseMonthlyReflectionOutput = (raw, entryCount, { goalLabels = [] } = {}) => {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'invalid_json' };
  if (parsed.concern === true) return { ok: true, value: { concern: true } };

  const opening = asNonEmptyString(parsed.opening);
  const body = asNonEmptyString(parsed.body);
  if (!opening || !body) return { ok: false, error: 'missing_reflection_text' };

  const patterns = Array.isArray(parsed.patterns)
    ? parsed.patterns.map((p) => parsePattern(p, entryCount)).filter(Boolean)
    : [];

  const crisis = crisisIndexes(parsed.crisisEntries, entryCount);
  const highlights = parseHighlights(parsed.highlights, entryCount, crisis);
  const goals = parseGoals(parsed.goals, goalLabels);

  const question = asNonEmptyString(parsed.socraticQuestion);
  const socraticQuestion =
    question && question.length <= MAX_SOCRATIC_QUESTION_CHARS ? question : null;

  return {
    ok: true,
    value: { concern: false, opening, body, patterns, socraticQuestion, highlights, goals },
  };
};
