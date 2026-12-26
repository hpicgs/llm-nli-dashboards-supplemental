import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serveModels } from './models.js';
import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import { serveSnapshot } from './snapshot.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const replica = fileURLToPath(new URL('../../dashboards/src', import.meta.url));
// Resolve the official source entries directly, including workspace-internal imports.
const checkout = process.env.VACP_ROOT || fileURLToPath(new URL('../../../VACP', import.meta.url));
const sdk = resolve(checkout, 'packages/sdk/src');
const duckdb = resolve(checkout, 'packages/duckdb/src');
const ai = resolve(checkout, 'packages/ai/src');
const overlay = resolve(checkout, 'packages/overlay/src');

// Compile the checkout's StyleX shadow sheet plugin against our own build
// dependencies, without installing anything in the reference repository.
async function presenceSheet() {
  const file = resolve(checkout, 'tools/stylex/shadow-sheet.ts');
  const compiled = await transformWithEsbuild(readFileSync(file, 'utf8'), file, {
    loader: 'ts', format: 'cjs', target: 'node22',
  });
  const dir = fileURLToPath(new URL('./node_modules/.cache', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, 'shadow-sheet.cjs');
  writeFileSync(path, compiled.code);
  const { stylexShadowSheet } = createRequire(import.meta.url)(path);
  return stylexShadowSheet({ root: overlay, id: 'virtual:vacp-presence-sheet' });
}

export default defineConfig({
  resolve: {
    alias: {
      '@agent': resolve(here, 'src/chat/agent.js'),
      '@connection': resolve(here, 'src/connection.js'),
      '@presence': resolve(here, 'src/chat/presence.js'),
      '@replica': replica,
      '@ethivia/vacp-ai': ai + '/index.ts',
      '@ethivia/vacp-overlay': overlay + '/index.ts',
      '@ethivia/vacp-sdk/agent': sdk + '/entries/agent.ts',
      '@ethivia/vacp-sdk/presence': sdk + '/entries/presence.ts',
      '@ethivia/vacp-sdk/data': sdk + '/entries/data.ts',
      '@ethivia/vacp-sdk': sdk + '/entries/index.ts',
      '@ethivia/vacp-duckdb': duckdb + '/index.ts',
    },
    dedupe: ['react-markdown', 'remark-gfm', '@ai-sdk/anthropic', '@ai-sdk/openai', '@ai-sdk/openai-compatible', '@ai-sdk/react', 'react', 'react-dom', 'd3', 'zod', '@duckdb/duckdb-wasm', 'apache-arrow', 'ai', '@stylexjs/stylex'],
  },
  plugins: [presenceSheet(), react(), {
    name: 'models',
    configureServer: serveModels,
    configurePreviewServer: serveModels,
  }, {
    name: 'snapshot',
    configureServer: serveSnapshot,
    configurePreviewServer: serveSnapshot,
  }],
  server: { port: 5174, fs: { allow: [here, resolve(here, '../shared'), replica, sdk, duckdb, ai, overlay] } },
  preview: { port: 4174 },
});
