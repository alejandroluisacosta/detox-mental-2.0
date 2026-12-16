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

/**
 * Validate call 1's JSON against the month's `entryCount` entries (E1…En).
 * Unknown entry labels are dropped, and so is a pattern left with fewer than
 * two entries. Keys a later slice reads (highlights, goals…) are ignored here.
 * A Concern Flag (`concern: true`, strictly) short-circuits everything else:
 * the value is `{ concern: true }` and no other key is read.
 * @returns {{ ok: true, value } | { ok: false, error: string }}
 */
export const parseMonthlyReflectionOutput = (raw, entryCount) => {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'invalid_json' };
  if (parsed.concern === true) return { ok: true, value: { concern: true } };

  const opening = asNonEmptyString(parsed.opening);
  const body = asNonEmptyString(parsed.body);
  if (!opening || !body) return { ok: false, error: 'missing_reflection_text' };

  const patterns = Array.isArray(parsed.patterns)
    ? parsed.patterns.map((p) => parsePattern(p, entryCount)).filter(Boolean)
    : [];

  const question = asNonEmptyString(parsed.socraticQuestion);
  const socraticQuestion =
    question && question.length <= MAX_SOCRATIC_QUESTION_CHARS ? question : null;

  return { ok: true, value: { concern: false, opening, body, patterns, socraticQuestion } };
};
