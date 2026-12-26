import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';

// Only the local server knows provider credentials and the upstream URL.
// OpenAI models use the Responses API: some of them, such as gpt-6-luna, take
// function tools with a level of reasoning only there. Ollama uses Chat Completions.
export function languageModel(entry) {
  const baseURL = location.origin + '/api/models/' + entry.id + '/v1';
  if (entry.provider === 'anthropic') return createAnthropic({ baseURL, apiKey: 'local-proxy' })(entry.model);
  if (entry.provider === 'openai') return createOpenAI({ baseURL, apiKey: 'local-proxy' }).responses(entry.model);
  return createOpenAICompatible({ name: entry.provider, baseURL, includeUsage: true }).chatModel(entry.model);
}
