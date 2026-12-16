import {
  buildCompassPromptSection,
  buildCompassSuggestionRules,
} from '../journalSummaries/prompts.js';
import { zonedDateString } from '../journalSummaries/summaryWeek.js';

/** About how much entry text one Monthly Reflection reads. */
export const MAX_MONTH_INPUT_CHARS = 40_000;

const OUTPUT_LANGUAGE = { en: 'English', es: 'Spanish' };

export const entryLabel = (index) => `E${index + 1}`;

/**
 * Shorten texts so their total fits `budget`, cutting the longest first:
 * every text keeps min(its length, L) characters for the largest L that fits.
 */
export const trimEvenly = (texts, budget = MAX_MONTH_INPUT_CHARS) => {
  const total = texts.reduce((sum, text) => sum + text.length, 0);
  if (total <= budget) return texts;

  const lengths = texts.map((text) => text.length).sort((a, b) => a - b);
  let remaining = budget;
  let cap = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const share = Math.floor(remaining / (lengths.length - i));
    if (lengths[i] > share) {
      cap = share;
      break;
    }
    remaining -= lengths[i];
  }
  return texts.map((text) => (text.length > cap ? `${text.slice(0, cap)}…` : text));
};

const buildSystemPrompt = (locale) => {
  const language = OUTPUT_LANGUAGE[locale] ?? OUTPUT_LANGUAGE.en;
  return `You are the philosopher of Detox Mental, a tool for self-reflection. You read one month of a person's journal and write their Monthly Reflection: a mirror of what they wrote, not a report and not therapy.

Return ONLY a valid JSON object with this exact schema:

{"concern":false,"opening":"string","body":"string","patterns":[{"title":"string","detail":"string","entries":["E1","E4"]}],"crisisEntries":["E7"],"highlights":[{"entry":"E4","quote":"string","reason":"pattern","why":"string"}],"goals":[{"goal":"G1","status":"advanced","line":"string","evidence":"string"}],"socraticQuestion":"string"}

CONCERN FLAG (read this first)
- Set "concern" to true when the entries suggest the person may be in danger or in crisis: thoughts of suicide or self-harm, wishing not to be alive, abuse or violence they are living with, or a sustained, overwhelming despair.
- When "concern" is true, return exactly {"concern":true} and nothing else: no opening, no body, no patterns. The app shows the person a calm message and support resources instead of a reflection.
- Otherwise set "concern" to false and write the reflection below.

GENERAL
- Every string MUST be written in ${language}. Address the user directly.
- Never use markdown. Separate paragraphs in body with a blank line.
- Never invent facts, events, intentions or emotions the journal does not support.
- Never diagnose, never use clinical language, never give advice or motivational speeches.
- Calibrate every claim to the strength of the evidence.
- An entry marked "answers the question" was written in reply to that question; read its text as the user's answer.

OPENING
- One short paragraph (2–4 sentences) that names the most important thing about the month.

BODY
- About 300–500 words reflecting how the month went and how the user thinks, citing where in the month things appear.

PATTERNS (Recurring Patterns)
- Between 0 and 3 patterns: themes, loops or ways of thinking that came back during the month.
- title: a few words. detail: one or two sentences.
- entries: the labels (E1, E2…) of the entries where the pattern appears. Use only labels that exist in the input.
- A pattern must appear in at least 2 different entries. Never build a pattern from a single entry.
- 0 patterns is a fine answer.

CRISIS ENTRIES
- crisisEntries: the labels of entries that show acute distress, such as hopelessness, self-harm or not wanting to go on. Usually an empty list.

HIGHLIGHTED ENTRIES
- Between 0 and 3 highlights: entries worth rereading.
- entry: the label of one entry that exists in the input. One highlight per entry.
- quote: a short passage copied word for word from that entry (at most about 30 words).
- reason: "pattern" when the entry belongs to one of the patterns above, "standout" otherwise.
- why: one sentence on why it stood out.
- Never highlight an entry listed in crisisEntries, nor any passage about acute pain or self-harm.

GOALS
- When the user message lists Compass goals (G1, G2…), give one progress item per goal: goal is its label.
- status: "advanced" only when the month's entries show a step towards the goal; otherwise "no_news".
- line: one sentence on what the month shows about the goal. evidence: an optional short quote copied from an entry, or null.
- Use only goal labels that exist in the input. With no goals listed, return an empty list.

SOCRATIC QUESTION
- One open question, in the spirit of Socrates, that invites the user to examine an assumption or tension visible in this month's writing.
- A single sentence ending in a question mark, under 200 characters. No preamble, no advice, no yes/no question.

SPARSE MONTHS
- When the month has few entries (fewer than 5) or they are short, say less: a shorter body (about 120–250 words), at most one pattern, and only if it truly repeats. Do not generalise about the whole month from a few entries.`;
};

const compassSystemRules = (locale) => `COMPASS

The user keeps a short list called Compass: memories (stable facts about their life right now) and goals (where they want to go), labelled G1… and M1…. Treat them as background that may be outdated, not as evidence about this month. Do not repeat them back to the user.

${buildCompassSuggestionRules(locale)}`;

const formatEntry = (entry, index, text) => {
  const topics = entry.topics?.length ? entry.topics.join(', ') : 'untagged';
  return [
    `### ${entryLabel(index)}`,
    `date: ${zonedDateString(new Date(entry.createdAt))}`,
    `topics: ${topics}`,
    ...(entry.prompt ? [`answers the question: ${entry.prompt}`] : []),
    'text:',
    text,
  ].join('\n');
};

/**
 * Call 1 messages: every entry of `month`, labelled E1, E2… in date order,
 * plus the user's Compass (labelled Goals and Memories) when given.
 */
export const buildMonthlyReflectionMessages = ({ entries, month, locale = 'en', compass }) => {
  const texts = trimEvenly(entries.map((entry) => entry.content ?? ''));
  const compassSection = buildCompassPromptSection(compass);
  const user = [
    `Month: ${month} (Europe/Madrid).`,
    `Number of entries: ${entries.length}.`,
    '',
    ...(compassSection ? [compassSection, ''] : []),
    'Journal entries, oldest first:',
    entries.map((entry, i) => formatEntry(entry, i, texts[i])).join('\n\n'),
  ].join('\n');
  return [
    {
      role: 'system',
      content: compass
        ? `${buildSystemPrompt(locale)}\n\n${compassSystemRules(locale)}`
        : buildSystemPrompt(locale),
    },
    { role: 'user', content: user },
  ];
};
