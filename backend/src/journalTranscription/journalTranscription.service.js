import { defaultLlm } from '../llm/llm.js';
import { normalizeLlmOutput } from '../onboarding/parsers/normalizeLlmOutput.js';
import { buildTranscriptionMessages } from './buildTranscriptionMessages.js';

const DEFAULT_VISION_MODEL = 'Qwen/Qwen3-VL-30B-A3B-Instruct';

/**
 * Sends a handwritten image to a vision-language model and returns
 * the transcribed text. The model is configurable via HF_JOURNAL_VISION_MODEL.
 * @param { { buffer: Buffer, mimeType: string, llm?: object } } input
 * @returns { Promise<string> } Normalized transcription (empty string if unreadable).
 */
export const transcribeJournalImage = async ({ buffer, mimeType, llm = defaultLlm }) => {
  const imageDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  const model = process.env.HF_JOURNAL_VISION_MODEL || DEFAULT_VISION_MODEL;

  const { text } = await llm.complete({
    feature: 'journal_transcription',
    model,
    messages: buildTranscriptionMessages(imageDataUrl),
    maxTokens: 1024,
    temperature: 0,
  });

  return normalizeLlmOutput(text);
};
