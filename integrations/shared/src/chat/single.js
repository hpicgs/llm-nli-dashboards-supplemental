import { createConversation, conversationTrace } from '@agent';
import { attachPresence } from '@presence';

export async function answer(connection, page, { text, provider, model, timeoutMs }) {
  const models = await (await fetch('/api/models')).json();
  const matches = models.filter(m => (!provider || provider === m.provider) && (!model || model === m.model));
  if (model && matches.length > 1) throw Error('Ambiguous model name. Specify the provider.');
  const entry = matches.find(m => m.available);
  if (!entry) throw Error('No matching model available. Check models.yaml and the server environment.');
  if (entry.provider !== 'ollama' && !model) throw Error('Select a hosted model explicitly by name.');

  const detach = attachPresence(connection);
  let finish;
  const chat = createConversation(connection.runtime, entry, event => { finish = event; });
  let timedOut = false, grace, expire;
  const expired = new Promise(resolve => { expire = resolve; });
  const started = performance.now();
  const timeout = setTimeout(() => {
    timedOut = true;
    void chat.stop();
    // A tool that ignores the stop keeps the chat open. End the turn anyway
    // and return what the chat holds so far.
    grace = setTimeout(expire, 5000);
  }, timeoutMs);
  try {
    await Promise.race([chat.sendMessage({ text }), expired]);
    const reply = chat.messages.find(m => m.role === 'assistant');
    const parts = reply?.parts ?? [];
    const rawResponse = parts.filter(p => p.type === 'text').map(p => p.text).join('');
    const stop = finish?.finishReason ?? null;
    let status = 'completed';
    if (timedOut) status = 'timeout';
    else if (chat.error || finish?.isError || finish?.isDisconnect) status = 'error';
    else if (finish?.isAbort) status = 'cancelled';
    else if (stop === 'tool-calls') status = 'max_steps';
    else if (stop !== 'stop' || !rawResponse.trim()) status = 'incomplete';
    return {
      ...conversationTrace(page, entry, chat.messages, chat),
      status, finishReason: stop, rawResponse,
      durationMs: Math.round(performance.now() - started),
      usage: reply?.metadata?.totalUsage ?? null,
      error: chat.error?.message ?? null,
    };
  } finally {
    clearTimeout(timeout);
    clearTimeout(grace);
    chat.dispose?.();
    detach();
  }
}
