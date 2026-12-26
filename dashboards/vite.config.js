import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// The frozen snapshot lives outside the app (data/snapshot) so that question generation and the
// replica read the same files. It is served under /data in dev/preview and copied to dist/data on build.
const SNAPSHOT = path.resolve(__dirname, '../data/snapshot');
const SKIP = ['raw', 'screenshots'];
const TYPES = { '.json': 'application/json', '.csv': 'text/csv; charset=utf-8' };

function snapshotPlugin() {
  const serve = (req, res, next) => {
    if (!req.url.startsWith('/data/')) return next();
    const rel = decodeURIComponent(req.url.slice(6).split('?')[0]);
    const file = path.join(SNAPSHOT, rel);
    if (!file.startsWith(SNAPSHOT) || SKIP.includes(rel.split('/')[0]) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return next();
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  };
  return {
    name: 'snapshot-data',
    configureServer(server) { server.middlewares.use(serve); },
    configurePreviewServer(server) { server.middlewares.use(serve); },
    closeBundle() {
      const out = path.resolve(__dirname, 'dist/data');
      fs.cpSync(path.join(SNAPSHOT, 'konjunktur'), path.join(out, 'konjunktur'), { recursive: true });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), snapshotPlugin()],
  server: { port: 5173, fs: { allow: ['..'] } },
  preview: { port: 4173 },
});
