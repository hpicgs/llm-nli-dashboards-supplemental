import test from 'node:test';
import assert from 'node:assert/strict';
import { applySettings } from '../../shared/models.js';

const agent = () => ({ model: 'm', temperature: 0.2, max_tokens: 4096, messages: [] });

test('an entry without settings leaves the request of the agent unchanged', () => {
  assert.deepEqual(applySettings(agent(), { provider: 'openai', model: 'm' }), agent());
});

test('reasoning replaces the temperature in the format of each provider', () => {
  assert.deepEqual(applySettings(agent(), { provider: 'openai', model: 'm', reasoning: 'low' }),
    { model: 'm', max_tokens: 4096, messages: [], reasoning: { effort: 'low', summary: 'auto' } });
  assert.deepEqual(applySettings(agent(), { provider: 'anthropic', model: 'm', reasoning: 'high' }),
    { model: 'm', max_tokens: 16000, messages: [], thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: 'high' } });
});

test('an Ollama entry sets reasoning and temperature', () => {
  assert.deepEqual(applySettings(agent(), { provider: 'ollama', model: 'm', reasoning: 'low', temperature: 0 }),
    { model: 'm', max_tokens: 4096, messages: [], reasoning_effort: 'low', temperature: 0 });
});
