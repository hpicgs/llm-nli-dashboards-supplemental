import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from 'vega-lite';
import { View, parse } from 'vega';
import { loadPage } from '../snapshot.js';
import { createDashboard } from '../../shared/src/model.js';
import { instructionPrompt, specification } from '../src/prompt.js';

test('every Vega-Lite view reads the original CSV and resolves its series and scaling', async () => {
  for (const site of ['konjunktur']) {
    for (const { slug } of (await loadPage(site)).index.dashboards) {
      const page = createDashboard(await loadPage(site, slug));
      const prompt = instructionPrompt(page);
      for (const card of page.cards.filter(c => c.data)) {
        const { chart } = card.indicator;
        const spec = specification(card);
        assert.equal(spec.data.url, chart.csv);
        assert(prompt.includes(JSON.stringify(spec)));
        const compiled = compile(spec).spec;
        const loader = { load: async path => page.csv[path] };
        const view = new View(parse(compiled), { renderer: 'none', loader });
        try {
          await view.runAsync();
          const tuples = compiled.data.flatMap(d => view.data(d.name)).filter(row => row.series && row.cell != null);
          for (const s of chart.series) {
            const name = s.name.trim();
            const label = site + '/' + slug + ' ' + name;
            const source = card.table.rows.map(row => row[s.csvColumnIndex]).filter(v => v !== '');
            const actual = tuples.filter(row => row.series === name && row.cell !== '');
            if (!s.visibleInitially) {
              assert.equal(actual.length, 0, label);
              continue;
            }
            const tooltip = chart.config.tooltip;
            const factor = Number(tooltip.mathPow) || 1;
            const scale = v => tooltip.mathOperation === 'MATH_DIVIDER' ? v / factor : v * factor;
            assert.deepEqual(new Set(actual.map(row => row.value)), new Set(source.map(scale)), label);
          }
        } finally {
          view.finalize();
        }
      }
    }
  }
});

test('a new conversation uses the current legend, without modifying files', async () => {
  const page = createDashboard(await loadPage('konjunktur', 'Bauwirtschaft'));
  const before = instructionPrompt(page);
  const csv = { ...page.csv };
  page.cards[0].setVisibility(0, false);
  assert.notEqual(instructionPrompt(page), before);
  assert.deepEqual(page.csv, csv);
});
