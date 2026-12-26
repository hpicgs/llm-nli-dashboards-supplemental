import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serveSnapshot } from './snapshot.js';
import { serveModels } from './models.js';
import { servePython } from './python-assets.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const replica = resolve(root, '../../dashboards/src');
const encoding = resolve(root, '../../data/vega_lite');

function mount(server) {
  serveSnapshot(server);
  serveModels(server);
  servePython(server);
}

export default defineConfig({
  resolve: {
    alias: {
      '@replica': replica,
      '@agent': resolve(root, 'src/agent.js'),
      '@connection': resolve(root, 'src/connection.js'),
      '@presence': resolve(root, 'src/presence.js'),
    },
    dedupe: ['react-markdown', 'remark-gfm', '@ai-sdk/anthropic', '@ai-sdk/openai', '@ai-sdk/openai-compatible', 'react', 'react-dom', 'd3', '@ai-sdk/react'],
  },
  plugins: [react(), { name: 'lumos', configureServer: mount, configurePreviewServer: mount }],
  server: { port: 5175, fs: { allow: [root, resolve(root, '../shared'), replica, encoding] } },
  preview: { port: 4175 },
});
