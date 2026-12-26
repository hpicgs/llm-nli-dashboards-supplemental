import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function serveModels(server, { file, parse, z }) {
  const config = z.object({
    models: z.array(z.object({
      provider: z.enum(['ollama', 'openai', 'anthropic']),
      model: z.string().trim().min(1),
      // Optional: the level of reasoning in the words of the provider (e.g. low, medium, high),
      // or, for an Ollama model with a thinking switch, true (on) or false (off).
      reasoning: z.union([z.string().trim().min(1), z.boolean()]).optional(),
      // Optional, Ollama only: replaces the temperature of the agent.
      temperature: z.number().min(0).optional(),
    }).strict().refine(m => m.temperature === undefined || m.provider === 'ollama',
      { message: 'temperature is a setting for Ollama only' })
      .refine(m => typeof m.reasoning !== 'boolean' || m.provider === 'ollama',
        { message: 'reasoning true or false is a setting for Ollama only' })).min(1),
  });

  // MODELS_FILE names another list, such as the one that the evaluation harness writes for a run.
  if (process.env.MODELS_FILE) file = process.env.MODELS_FILE;
  const { models } = config.parse(parse(readFileSync(file, 'utf8')));
  const providers = {
    ollama: { url: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434') + '/v1/chat/completions' },
    openai: { url: 'https://api.openai.com/v1/responses', key: process.env.OPENAI_API_KEY },
    anthropic: { url: 'https://api.anthropic.com/v1/messages', key: process.env.ANTHROPIC_API_KEY },
  };
  // The path that the client of each provider posts to (src/chat/model.js).
  const endpoints = { ollama: 'chat/completions', openai: 'responses', anthropic: 'messages' };

  server.middlewares.use('/api/models', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const json = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (req.method === 'GET' && req.url === '/') {
      return json(200, models.map((entry, id) => ({
        id, ...entry, available: entry.provider === 'ollama' || !!providers[entry.provider].key,
      })));
    }
    const match = req.url.match(/^\/(\d+)\/v1\/(chat\/completions|responses|messages)$/);
    const entry = match && models[Number(match[1])];
    if (req.method !== 'POST' || !entry || match[2] !== endpoints[entry.provider]) {
      return json(404, { error: 'Unbekanntes Modell' });
    }
    if (req.headers.origin !== 'http://' + req.headers.host && req.headers.origin !== 'https://' + req.headers.host) {
      return json(403, { error: 'Ungültige Herkunft' });
    }
    const { provider, model } = entry;
    const { url, key } = providers[provider];
    if (provider !== 'ollama' && !key) return json(503, { error: 'API-Schlüssel fehlt' });
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) return json(413, { error: 'Anfrage zu groß' });
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (body.model !== model) return json(400, { error: 'Modellkonfiguration geändert' });
      applySettings(body, entry);
      const headers = { 'content-type': 'application/json' };
      if (provider === 'openai') headers.authorization = 'Bearer ' + key;
      if (provider === 'anthropic') {
        headers['x-api-key'] = key;
        headers['anthropic-version'] = '2023-06-01';
      }
      const upstream = await fetch(url, {
        method: 'POST', headers, body: JSON.stringify(body), signal: abort.signal, redirect: 'error',
      });
      if (!upstream.ok) {
        await upstream.body?.cancel();
        return json(upstream.status, { error: 'Modellanfrage fehlgeschlagen (' + upstream.status + ')' });
      }
      res.writeHead(200, { 'Content-Type': upstream.headers.get('content-type') || 'text/event-stream' });
      await pipeline(Readable.fromWeb(upstream.body), res);
    } catch {
      if (!res.headersSent && !abort.signal.aborted) json(502, { error: 'Modelldienst nicht erreichbar' });
      else res.destroy();
    }
  });
}

// The settings of an entry replace those of the agent in the request to the provider.
// Without reasoning or temperature in the entry, the request stays as the agent wrote it.
export function applySettings(body, { provider, reasoning, temperature }) {
  if (reasoning !== undefined) {
    // Reasoning models of OpenAI and Anthropic take no temperature.
    delete body.temperature;
    if (provider === 'anthropic') {
      // As in the item generation: adaptive thinking with a summary of the reasoning, and the
      // level as effort. The output limit includes the reasoning.
      body.thinking = { type: 'adaptive', display: 'summarized' };
      body.output_config = { ...body.output_config, effort: reasoning };
      body.max_tokens = Math.max(body.max_tokens ?? 0, 16000);
    } else if (provider === 'openai') {
      // OpenAI Responses: the level as effort, with a summary of the reasoning.
      body.reasoning = { ...body.reasoning, effort: reasoning, summary: 'auto' };
    } else {
      // Ollama's OpenAI-compatible Chat Completions endpoint takes no think field, only
      // reasoning_effort. For a model with a thinking switch, Ollama turns any level into true
      // and "none" into false, so true is sent as "high" and false as "none".
      body.reasoning_effort = reasoning === true ? 'high' : reasoning === false ? 'none' : reasoning;
    }
  }
  if (temperature !== undefined) body.temperature = temperature;
  return body;
}
