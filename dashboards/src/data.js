// Loads the frozen snapshot (data/snapshot), served by Vite under /data (see vite.config.js).
const BASE = `${import.meta.env.BASE_URL}data/`;
const cache = new Map();

function get(url, kind = 'json') {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return kind === 'json' ? r.json() : r.text();
    }));
  }
  return cache.get(url);
}

export const SITES = {
  konjunktur: { name: 'Dashboard Konjunktur', home: 'Aktuelles' },
};

export const loadIndex = (site) => get(`${BASE}${site}/dashboards.json`);
export const loadDashboard = (site, slug) => get(`${BASE}${site}/dashboards/${slug}.json`);
export const loadCsv = (site, path) => get(`${BASE}${site}/${path}`, 'text');
export const csvUrl = (site, path) => `${BASE}${site}/${path}`;
