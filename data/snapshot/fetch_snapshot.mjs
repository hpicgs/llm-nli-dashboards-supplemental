// Fetch a raw snapshot of dashboard-konjunktur.de.
//
//   node fetch_snapshot.mjs                 → raw/snapshot_konjunktur_<YYYY-MM-DD>.json.gz
//   then: python extract_snapshot.py --date <YYYY-MM-DD>
//
// The same requests as those that produced the snapshot of 2026-10-13 of the study.
// Node 18+ (global fetch), no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UA = 'llm-nli-dashboards-supplemental';
const SITES = {
  konjunktur: { base: 'https://www.dashboard-konjunktur.de', home: '/konjunktur' },
};

/** The crawl. `get(url)` returns a fetch Response for a site-relative URL. */
export async function crawl(nd, get) {
  const S = { files: {}, log: [] };
  const put = (p, c) => { S.files[p] = c; };
  put('nav.json', JSON.stringify({ navigationHome: nd.navigationHome, navigationContent: nd.navigationContent }, null, 1));
  const slugs = [...nd.navigationHome.map((t) => t.slug)];
  for (const t of nd.navigationContent) { slugs.push(t.slug); (t.subtopic || []).forEach((s) => slugs.push(s.slug)); }
  S.slugs = slugs;
  const csvIds = new Set();
  await Promise.all(slugs.map(async (slug) => {
    try {
      const r = await get('/api/hierarchy/getTopicContentSlug/' + encodeURIComponent(slug));
      const ht = await r.text(); put('topics/' + slug + '.json', ht);
      let h = []; try { h = JSON.parse(ht); } catch (e) { /* keep empty */ }
      if (!Array.isArray(h) || !h.length) { S.log.push(slug + ': no content ' + r.status); return; }
      const pt = await (await get('/api/dynamic-content/v2/ids?pageIds=' + h.map((x) => x.referenceId).join('%3B') + '&language=DE&view=COMPACT')).text();
      put('pages/' + slug + '.json', pt);
      const cids = JSON.parse(pt).flatMap((p) => p.componentIDs || []);
      const ct = await (await get('/api/dynamic-content-component/v2/ids?componentIds=' + cids.join('%3B') + '&newRendering=true')).text();
      put('components/' + slug + '.json', ct);
      for (const c of JSON.parse(ct)) { if (c.type === 'chart') { try { const j = JSON.parse(c.content); if (j.data?.fileDownloadRequestId) csvIds.add(j.data.fileDownloadRequestId); } catch (e) { /* skip */ } } }
    } catch (e) { S.log.push(slug + ': ERR ' + e); }
  }));
  const ids = [...csvIds]; S.nCsv = ids.length;
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map(async (id) => {
      const r = await get('/api/visualizationdownload/csv/' + id + '?newRendering=true');
      const t = await r.text();
      if (r.status === 200) put('csv/' + id + '.csv', t); else S.log.push('csv ' + id + ' ' + r.status);
    }));
  }
  return S;
}

async function main() {
  const date = new Date().toISOString().slice(0, 10);
  const sites = Object.keys(SITES);
  for (const site of sites) {
    const { base, home } = SITES[site];
    const get = (u) => fetch(base + u, { headers: { 'User-Agent': UA } });
    const html = await (await get(home)).text();
    const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (!m) throw new Error(`${site}: __NEXT_DATA__ not found on ${base}${home}`);
    const nd = JSON.parse(m[1]).props.pageProps;
    const S = await crawl(nd, get);
    const bundle = { site: base.replace('https://www.', ''), base, fetchedAt: new Date().toISOString(), userAgent: UA, files: S.files };
    const out = path.join(HERE, 'raw', `snapshot_${site}_${date}.json.gz`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(bundle)));
    console.log(`${site}: ${S.slugs.length} topics, ${S.nCsv} charts with CSV, ${Object.keys(S.files).length} files → ${path.relative(HERE, out)}`);
    if (S.log.length) console.log('  problems:', S.log.join('; '));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
