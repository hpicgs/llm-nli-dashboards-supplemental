import { fileURLToPath } from 'node:url';

export function itemInterface(url, { chromium, z, vite, integration }) {
  const root = fileURLToPath(new URL('.', url));
  const itemSchema = z.object({
    dashboard: z.string().regex(/^konjunktur\/[^/]+$/),
    question_stem: z.string().trim().min(1),
    // An open question has no options.
    options: z.array(z.string().trim().min(1)).min(2).max(26).optional(),
    // An optional line after the question and its options, such as an answer format.
    instruction: z.string().trim().min(1).optional(),
  });
  const settings = z.object({
    model: z.string().trim().min(1).optional(),
    provider: z.enum(['ollama', 'openai', 'anthropic']).optional(),
    timeoutMs: z.number().int().positive().max(2147400000).default(300000),
  }).strict();

  function prepareItem(input) {
    // Extract only public fields before crossing the browser boundary.
    const { dashboard, question_stem, options, instruction } = itemSchema.parse(input);
    const parts = [question_stem];
    if (options) parts.push(options.map((option, i) => '(' + String.fromCharCode(65 + i) + ') ' + option).join('\n'));
    if (instruction) parts.push(instruction);
    return { dashboard, text: parts.join('\n\n') };
  }

  // An optional existing local server lets a caller use a running build.
  // Otherwise start a private, ephemeral development server for this request.
  async function answerItem(input, { baseURL, ...options } = {}) {
    const { dashboard, text } = prepareItem(input);
    const request = { ...settings.parse(options), text };
    let server, browser;
    try {
      if (!baseURL) {
        const { createServer } = await vite();
        server = await createServer({ root, logLevel: 'silent',
          server: { host: '127.0.0.1', port: 0, open: false, hmr: false } });
        await server.listen();
        baseURL = server.resolvedUrls.local[0];
      }
      const url = new URL(baseURL);
      if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
        throw Error('Expected a local dashboard server URL.');
      }
      url.search = '?single';
      url.hash = '/' + dashboard.split('/').map(encodeURIComponent).join('/');
      browser = await chromium.launch();
      const page = await browser.newPage({ viewport: { width: 1425, height: 900 } });
      await page.goto(url.href);
      await page.waitForFunction(() => {
        if (document.querySelector('[role=alert]')) return true;
        const cards = document.querySelectorAll('.chart-holder');
        return window.__dashboardAnswer && document.fonts.status === 'loaded' &&
          cards.length > 0 && cards.length === document.querySelectorAll('svg.highcharts-root').length;
      });
      const problem = await page.evaluate(() => document.querySelector('[role=alert]')?.textContent);
      if (problem) throw Error(problem);

      const active = await page.locator('main').getAttribute('data-integration');
      if (active !== integration) throw Error('Expected ' + integration + ' but found ' + active);

      // Keep an outer deadline in case the page itself no longer responds.
      // The turn then counts as a timeout without its chat trace.
      let deadline;
      try {
        return await Promise.race([
          page.evaluate(args => window.__dashboardAnswer(args), request),
          new Promise(resolve => {
            deadline = setTimeout(() => resolve({
              dashboard, status: 'timeout', finishReason: null, rawResponse: '', messages: null,
              durationMs: request.timeoutMs + 15000, usage: null,
              error: 'Chat did not finish after timeout',
            }), request.timeoutMs + 15000);
          }),
        ]);
      } finally {
        clearTimeout(deadline);
      }
    } finally {
      try { await browser?.close(); } finally { await server?.close(); }
    }
  }
  return { answerItem, prepareItem };
}
