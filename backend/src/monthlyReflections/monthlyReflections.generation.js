import {
  getSummaryModelId,
  huggingFaceCompletion,
} from '../journalSummaries/journalSummaries.generation.js';
import { buildMonthlyReflectionMessages } from './monthlyPrompts.js';
import { parseMonthlyReflectionOutput } from './parseMonthlyReflectionOutput.js';

const MAX_REFLECTION_TOKENS = 2800;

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
  modelId,
});

/**
 * Model call 1. Resolves pattern entry labels to the month's entry IDs.
 * `complete` replaces the model call (tests); it resolves to the raw text.
 * Throws with `code` 'summary_timeout', 'missing_hf_token' or 'invalid_model_output'.
 */
export const generateMonthlyReflectionContent = async ({
  entries,
  month,
  locale = 'en',
  signal,
  complete = huggingFaceCompletion,
}) => {
  const modelId = getSummaryModelId();
  const messages = buildMonthlyReflectionMessages({ entries, month, locale });
  const raw = await complete({ messages, maxTokens: MAX_REFLECTION_TOKENS, signal, modelId });
  const parsed = parseMonthlyReflectionOutput(raw, entries.length);
  if (!parsed.ok) {
    throw Object.assign(new Error(parsed.error), { code: 'invalid_model_output' });
  }
  if (parsed.value.concern) return concernOnly(modelId);
  const { opening, body, patterns, socraticQuestion } = parsed.value;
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
    modelId,
  };
};
