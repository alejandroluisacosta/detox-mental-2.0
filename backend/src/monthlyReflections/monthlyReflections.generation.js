import { parseCompassSuggestions } from '../compass/parseCompassSuggestions.js';
import {
  getSummaryModelId,
  huggingFaceCompletion,
} from '../journalSummaries/journalSummaries.generation.js';
import { extractJsonObject } from '../journalSummaries/parseSummaryOutput.js';
import { zonedDateString } from '../journalSummaries/summaryWeek.js';
import { buildMonthlyReflectionMessages } from './monthlyPrompts.js';
import { parseMonthlyReflectionOutput } from './parseMonthlyReflectionOutput.js';

const MAX_REFLECTION_TOKENS = 3400;

/** Suggestions never fail the reflection: anything unexpected means none. */
const compassSuggestionsFrom = (raw, compass) => {
  if (!compass) return [];
  try {
    return parseCompassSuggestions(extractJsonObject(raw)?.compass, compass);
  } catch (err) {
    console.error('[monthly-reflections compass parse]', err);
    return [];
  }
};

/**
 * What a flagged month stores: the Concern Flag and nothing else. This is the
 * single place the write path drops the analysis; every content key call 1
 * can produce must be listed here empty.
 */
const concernOnly = (modelId) => ({
  concern: true,
  opening: '',
  body: '',
  patterns: [],
  socraticQuestion: null,
  highlights: [],
  goals: [],
  compassSuggestions: [],
  modelId,
});

/**
 * Model call 1. Resolves entry labels to the month's entries and goal labels
 * to the user's Compass Goals.
 * `complete` replaces the model call (tests); it resolves to the raw text.
 * Throws with `code` 'summary_timeout', 'missing_hf_token' or 'invalid_model_output'.
 */
export const generateMonthlyReflectionContent = async ({
  entries,
  month,
  locale = 'en',
  signal,
  compass,
  complete = huggingFaceCompletion,
}) => {
  const modelId = getSummaryModelId();
  const messages = buildMonthlyReflectionMessages({ entries, month, locale, compass });
  const raw = await complete({ messages, maxTokens: MAX_REFLECTION_TOKENS, signal, modelId });
  const goalsByLabel = new Map(
    (compass?.labelled ?? [])
      .filter((item) => item.kind === 'goal')
      .map((item) => [item.label.toUpperCase(), item]),
  );
  const parsed = parseMonthlyReflectionOutput(raw, entries.length, {
    goalLabels: goalsByLabel.keys(),
  });
  if (!parsed.ok) {
    throw Object.assign(new Error(parsed.error), { code: 'invalid_model_output' });
  }
  if (parsed.value.concern) return concernOnly(modelId);
  const { opening, body, patterns, socraticQuestion, highlights, goals } = parsed.value;
  return {
    concern: false,
    opening,
    body,
    socraticQuestion,
    patterns: patterns.map(({ title, detail, entryIndexes }) => ({
      title,
      detail,
      entryIds: entryIndexes.map((index) => entries[index].id),
    })),
    highlights: highlights.map(({ entryIndex, quote, reason, why }) => ({
      entryId: entries[entryIndex].id,
      entryDate: zonedDateString(new Date(entries[entryIndex].createdAt)),
      quote,
      reason,
      why,
    })),
    goals: goals.map(({ label, status, line, evidence }) => {
      const goal = goalsByLabel.get(label);
      return { goalId: goal.id, goal: goal.content, status, line, evidence };
    }),
    compassSuggestions: compassSuggestionsFrom(raw, compass),
    modelId,
  };
};
