import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = fileURLToPath(new URL('../../data/snapshot/', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function readPage(root, site, requestedSlug) {
  const manifest = await readFile(join(root, 'manifest.json'));
  const { snapshotDate, files } = JSON.parse(manifest);
  const hashes = new Map(files.map(file => [file.path, file.sha256]));
  async function checked(relative) {
    const path = site + '/' + relative;
    if (!hashes.has(path) || relative.split('/').includes('..')) throw Error('Unbekannte Datei: ' + path);
    const bytes = await readFile(join(root, path));
    if (sha256(bytes) !== hashes.get(path)) throw Error('Prüfsumme stimmt nicht: ' + path);
    return bytes.toString('utf8');
  }
  const index = JSON.parse(await checked('dashboards.json'));
  const entry = requestedSlug
    ? index.dashboards.find(d => d.slug.toLowerCase() === requestedSlug.toLowerCase())
    : index.dashboards.find(d => d.section === 'HOMEPAGE') ?? index.dashboards[0];
  if (!entry) throw Error('Unbekanntes Dashboard: ' + requestedSlug);
  const dashboard = JSON.parse(await checked('dashboards/' + entry.slug + '.json'));
  const paths = new Set(dashboard.indicators.flatMap(i => i.chart ? [i.chart.csv] : []));
  const csv = Object.fromEntries(await Promise.all([...paths].map(async path => [path, await checked(path)])));
  const revision = sha256(manifest);
  if (sha256(await readFile(join(root, 'manifest.json'))) !== revision) {
    throw Error('Der Datenstand hat sich beim Laden geändert.');
  }
  return { revision, snapshotDate, index, dashboard, csv };
}

export async function loadPage(site, slug, root = process.env.SNAPSHOT_ROOT || defaultRoot) {
  if (site !== 'konjunktur') throw Error('Unbekannte Website');
  // Retry once from a fresh manifest during a snapshot replacement.
  try {
    return await readPage(root, site, slug);
  } catch {
    return readPage(root, site, slug);
  }
}

export function serveSnapshot(server) {
  server.middlewares.use('/api/dashboard', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const params = new URL(req.url, 'http://localhost').searchParams;
    try {
      res.end(JSON.stringify(await loadPage(params.get('site'), params.get('slug'))));
    } catch (error) {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: error.path ? 'Datei nicht verfügbar: ' + error.path.split('/').pop() : error.message }));
    }
  });
}
