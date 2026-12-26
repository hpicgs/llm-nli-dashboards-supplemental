import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPage } from '../snapshot.js';
import { createDashboard } from '../../shared/src/model.js';

test('a session reads one revision, a new one picks up changes and incomplete updates fail', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dashboard-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const site = 'konjunktur';
  await mkdir(join(root, site, 'dashboards'), { recursive: true });
  await mkdir(join(root, site, 'csv'));
  async function publish(label, value, slugs) {
    const files = [];
    async function add(path, content) {
      path = site + '/' + path;
      await writeFile(join(root, path), content);
      files.push({ path, sha256: createHash('sha256').update(content).digest('hex') });
    }
    await add('dashboards.json', JSON.stringify({ dashboards: slugs.map(slug => ({ slug })) }));
    for (const slug of slugs) {
      await add('dashboards/' + slug + '.json', JSON.stringify({
        slug, name: label, indicators: [{ chart: { csv: 'csv/example.csv' } }],
      }));
    }
    await add('csv/example.csv', 'x;y\n1;' + value);
    await writeFile(join(root, 'manifest.json'), JSON.stringify({ files }));
  }
  await publish('Eins', 1, ['a']);
  const first = await loadPage(site, 'a', root);
  await publish('Zwei', 2, ['a', 'b']);
  const next = await loadPage(site, 'a', root);
  assert.notEqual(first.revision, next.revision);
  assert.equal(first.csv['csv/example.csv'], 'x;y\n1;1');
  assert.equal(next.csv['csv/example.csv'], 'x;y\n1;2');
  assert.equal(next.dashboard.name, 'Zwei');
  assert.equal((await loadPage(site, 'b', root)).dashboard.slug, 'b');
  await writeFile(join(root, site, 'csv/example.csv'), 'incomplete');
  await assert.rejects(loadPage(site, 'a', root), /Prüfsumme.*example.csv/);
});

test('each chart resolves its series against the source headers', async () => {
  for (const site of ['konjunktur']) {
    const { index } = await loadPage(site);
    for (const { slug } of index.dashboards) {
      const { cards } = createDashboard(await loadPage(site, slug));
      for (const { indicator, data, read } of cards) {
        if (!indicator.chart) continue;
        assert.deepEqual(read().visibility, indicator.chart.series.map(s => s.visibleInitially));
        assert.deepEqual(data.series.map(s => s.name), indicator.chart.series.map(s => s.name));
      }
    }
  }
});

test('card actions notify the dashboard, reject bad targets and isolate sessions', async () => {
  const page = await loadPage('konjunktur');
  const model = createDashboard(page);
  const card = model.cards.find(c => c.data?.series.some(s => s.visibleInitially));
  const index = card.read().visibility.indexOf(true);
  const { x } = card.data.series[index].points.find(p => p.y !== null);
  let changes = 0;
  const unsubscribe = model.subscribe(() => changes++);
  card.setHover(x);
  assert.equal(card.read().hover.x, x);
  card.setVisibility(index, false);
  assert.equal(card.read().hover, null);
  assert.throws(() => card.setVisibility(-1, true));
  assert.equal(changes, 2);
  const fresh = createDashboard(page).cards[model.cards.indexOf(card)];
  assert.equal(fresh.read().visibility[index], true);
  unsubscribe();
  card.setVisibility(index, true);
  assert.equal(changes, 2);
});
