import {
  buildFirstReflectionMessages,
  buildRevisionMessages,
  buildSummaryMessages,
} from './prompts.js';
import {
  extractJsonObject,
  findBestQuoteEntryId,
  parseSummaryOutput,
} from './parseSummaryOutput.js';
import { parseCompassSuggestions } from '../compass/parseCompassSuggestions.js';
import { defaultLlm } from '../llm/llm.js';
import { AppError } from '../errors/AppError.js';
import { logError, withoutMessage } from '../errors/logError.js';

const DEFAULT_SUMMARY_MODEL = 'Qwen/Qwen3-235B-A22B-Instruct-2507';

export const getSummaryModelId = () =>
  process.env.HF_JOURNAL_SUMMARY_MODEL || DEFAULT_SUMMARY_MODEL;

/** Maps a failed generation to the response each feature words its own way. */
export const generationFailure = (err, { unconfiguredKey, failedKey }) => {
  const cause = withoutMessage(err);
  if (err?.code === 'llm_misconfigured') return new AppError(503, unconfiguredKey, { cause });
  if (err?.code === 'llm_timeout') return new AppError(504, 'summaryTimeout', { cause });
  return new AppError(502, failedKey, { cause });
};

/** Suggestions never fail the summary: anything unexpected means none. */
const compassSuggestionsFrom = (req, raw, compass) => {
  if (!compass) return [];
  try {
    return parseCompassSuggestions(extractJsonObject(raw)?.compass, compass);
  } catch (err) {
    logError(req, 'compass_suggestions_parse_failed', withoutMessage(err));
    return [];
  }
};

/**
 * Call the model and return normalized summary fields + quote entry match,
 * plus Compass suggestions when a Compass context was sent.
 * @throws Error with code-like message prefixes for controller mapping
 */
const completeSummaryFromMessages = async ({
  req,
  feature,
  messages,
  entries,
  signal,
  // Fits 400–600 word reflections plus quote / topics / socratic / machiavelli / compass.
  maxTokens = 2200,
  compass,
  llm = defaultLlm,
}) => {
  const modelId = getSummaryModelId();
  const { text: raw } = await llm.complete({
    feature,
    model: modelId,
    messages,
    maxTokens,
    temperature: 0.5,
    signal,
  });
  const parsed = parseSummaryOutput(raw);
  if (!parsed.ok) {
    const err = new Error(parsed.error);
    err.code = 'invalid_model_output';
    throw err;
  }

  const bestQuoteEntryId = findBestQuoteEntryId(
    parsed.value.bestQuote,
    entries,
  );

  return {
    ...parsed.value,
    bestQuoteEntryId,
    modelId,
    compassSuggestions: compassSuggestionsFrom(req, raw, compass),
  };
};

export const generateWeeklySummaryContent = async ({
  req,
  entries,
  weekStart,
  weekEnd,
  locale = 'en',
  signal,
  compass,
  llm,
}) => {
  const messages = buildSummaryMessages({
    entries,
    weekStart,
    weekEnd,
    locale,
    compass,
  });
  return completeSummaryFromMessages({
    req,
    feature: 'weekly_summary',
    messages,
    entries,
    signal,
    compass,
    llm,
  });
};

export const generateWeeklySummaryRevision = async ({
  req,
  entries,
  weekStart,
  weekEnd,
  locale = 'en',
  generationCount,
  previousSummary,
  comments,
  signal,
  compass,
  llm,
}) => {
  const messages = buildRevisionMessages({
    entries,
    weekStart,
    weekEnd,
    locale,
    generationCount,
    previousSummary,
    comments,
    compass,
  });
  return completeSummaryFromMessages({
    req,
    feature: 'weekly_summary_revision',
    messages,
    entries,
    signal,
    compass,
    llm,
  });
};

/** Anonymous preview: one entry, a shorter reflection, a smaller token budget. */
export const generateFirstReflectionContent = async ({
  content,
  locale = 'en',
  signal,
  llm,
}) => {
  const entries = [{ id: 'first-entry', content, topics: [], createdAt: new Date() }];
  const messages = buildFirstReflectionMessages({ content, locale });
  return completeSummaryFromMessages({
    feature: 'first_reflection',
    messages,
    entries,
    signal,
    maxTokens: 900,
    llm,
  });
};
