// Screenshots of the replica: one full page per dashboard plus one crop per indicator card and chart.
//
//   npm run screenshots                       all dashboards
//   npm run screenshots -- --slug Energie     one dashboard
//   options: --width 1425  --out <dir>  --no-build
//
// Output (default): ../data/snapshot/screenshots/<site>/<slug>/
//   page.png              the whole dashboard (title, description, all cards); no sidebar, no breadcrumb
//   cards/NN_card.png     indicator card (headline, KPI tiles, chart title, chart, link)
//   charts/NN_chart.png   chart only (the SVG, 400 px high, incl. legend)
//   index.json            file list with indicator ids, headlines, CSV paths and crop boxes
// plus screenshots/index.json for all dashboards.
//
// Width 1425 px gives cards of 558 px and charts of 526 px, the geometry of the original pages at 1440 px with
// a scrollbar. Chromium: Playwright's bundled browser (`npx playwright install chromium` once) or CHROMIUM_PATH.
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.length ? v.join(' ') : true];
}));
const width = +(args.width || 1425);
const outRoot = path.resolve(root, args.out || '../data/snapshot/screenshots');
const snapshot = path.resolve(root, '../data/snapshot');
const sites = ['konjunktur'];

if (!args['no-build'] || !fs.existsSync(path.join(root, 'dist/index.html'))) {
  await build({ root, logLevel: 'warn' });
}
const server = await preview({ root, preview: { port: 4317, strictPort: false }, logLevel: 'warn' });
const base = server.resolvedUrls.local[0];

const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: +(args.scale || 1) });
page.on('pageerror', (e) => console.error('page error:', e.message));

const all = [];
for (const site of sites) {
  const idx = JSON.parse(fs.readFileSync(path.join(snapshot, site, 'dashboards.json'), 'utf8'));
  for (const d of idx.dashboards) {
    if (args.slug && args.slug !== d.slug) continue;
    const dash = JSON.parse(fs.readFileSync(path.join(snapshot, site, 'dashboards', `${d.slug}.json`), 'utf8'));
    const dir = path.join(outRoot, site, d.slug);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, 'cards'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'charts'), { recursive: true });

    await page.goto(`${base}#/${site}/${d.slug}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction((n) => document.querySelectorAll('svg.highcharts-root').length >= n, d.charts, { timeout: 30000 });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);

    // page.png: the dashboard area only (rendered in the normal layout so charts keep their size;
    // the sidebar and the breadcrumb are cut away). Region: main column, from 20 px above the title to the end.
    const clip = await page.evaluate(() => {
      const main = document.querySelector('main.main').getBoundingClientRect();
      const title = document.querySelector('.description h2').getBoundingClientRect();
      const y = Math.round(title.top + scrollY - 20);
      return { x: Math.round(main.left + scrollX), y, width: Math.round(main.width), height: Math.round(main.bottom + scrollY - y) };
    });
    await page.screenshot({ path: path.join(dir, 'page.png'), fullPage: true, clip });
    // crop boxes in page.png coordinates
    const boxes = await page.evaluate((c) => [...document.querySelectorAll('article.card')].map((a) => {
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x + scrollX - c.x), y: Math.round(b.y + scrollY - c.y), width: Math.round(b.width), height: Math.round(b.height) }; };
      return { card: r(a), chart: r(a.querySelector('svg.highcharts-root')) };
    }), clip);
    const cards = await page.$$('article.card');
    const items = [];
    for (let i = 0; i < cards.length; i++) {
      const ind = dash.indicators[i];
      const nn = String(i + 1).padStart(2, '0');
      await cards[i].screenshot({ path: path.join(dir, 'cards', `${nn}_card.png`) });
      const svg = await cards[i].$('svg.highcharts-root');
      if (svg) {
        await svg.screenshot({ path: path.join(dir, 'charts', `${nn}_chart.png`) });
      }
      items.push({
        n: i + 1, indicatorId: ind.id, headline: ind.headline, chartTitle: ind.chart?.config?.title?.text?.replace(/<[^>]+>/g, '') || null,
        csv: ind.chart?.csv ? `${site}/${ind.chart.csv}` : null,
        card: `cards/${nn}_card.png`, chart: svg ? `charts/${nn}_chart.png` : null,
        cardBoxInPage: boxes[i]?.card, chartBoxInPage: boxes[i]?.chart,
      });
    }
    const entry = { site, slug: d.slug, name: d.name, page: 'page.png', viewportWidth: width, indicators: items };
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(entry, null, 1));
    all.push({ site, slug: d.slug, name: d.name, dir: `${site}/${d.slug}`, cards: items.length });
    console.log(`${site}/${d.slug}: page + ${items.length} cards`);
  }
}
if (!args.slug) {
  fs.writeFileSync(path.join(outRoot, 'index.json'), JSON.stringify({ createdAt: new Date().toISOString(), viewportWidth: width, renderer: 'dashboards/ (React + d3 replica)', dashboards: all }, null, 1));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
