import { InferenceClient } from '@huggingface/inference';

/** The only module that may import the Hugging Face SDK (ADR 0020; ESLint enforces it). */
export const huggingFaceAdapter = {
  // Read per call: dotenv loads after the modules are imported.
  isConfigured: () => Boolean(process.env.HF_TOKEN),

  async complete({ messages, model, maxTokens, temperature, signal }) {
    const client = new InferenceClient(process.env.HF_TOKEN);
    let response;
    try {
      response = await client.chatCompletion(
        { model, messages, max_tokens: maxTokens, temperature },
        { signal },
      );
    } catch (err) {
      err.upstreamStatus = err.httpResponse?.status;
      throw err;
    }

    if (!response.choices[0]) throw new Error('no choices in the response');
    const content = response.choices[0].message?.content;
    const { usage } = response;
    return {
      text: typeof content === 'string' ? content : '',
      usage: usage && {
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
      },
    };
  },
};
