import { z } from 'zod';
import { plainText } from './projection.js';

export function registerChartActions(actions, charts) {
  const byRef = new Map(charts.map(chart => [chart.root, chart]));
  const chartRef = z.string().describe('vacp:// reference of the Visualization');
  const index = z.number().int().nonnegative();

  function register(name, description, fields, target, run, candidates = charts) {
    if (!candidates.length) return;
    actions.operation('mutation', name, description)
      .affects(...candidates.map(chart => chart[target]))
      .params(z.strictObject({ chartRef, ...fields }))
      .focus(params => ({ ref: byRef.get(params.chartRef)?.[target] ?? params.chartRef, detail: params }))
      .handle(params => {
        const chart = byRef.get(params.chartRef);
        if (!candidates.includes(chart)) throw Error('Unbekanntes Diagramm oder Aktion nicht verfügbar');
        return run(chart.card, params);
      });
  }

  register('chart.set_visibility', 'Set visibility of a legend series by its zero-based seriesIndex.',
    { seriesIndex: index, visible: z.boolean() }, 'legend', (card, { seriesIndex, visible }) => {
      card.setVisibility(seriesIndex, visible);
      return { seriesIndex, visible };
    });

  register('chart.focus_point', 'Show the chart tooltip at the original CSV rowIndex of a visible seriesIndex. Both start at zero, excluding the header.',
    { seriesIndex: index, rowIndex: index }, 'hover', (card, { seriesIndex, rowIndex }) => {
      const p = card.data.series[seriesIndex]?.points.find(point => point.index === rowIndex);
      if (!p || p.y === null || !card.read().visibility[seriesIndex]) throw Error('Kein sichtbarer Datenpunkt');
      card.setHover(p.x);
      return { tooltip: plainText(card.tooltipHtml()) };
    });

  register('chart.clear_focus', 'Clear the chart tooltip.', {}, 'hover', card => {
    card.setHover(null);
    return { tooltip: null };
  });

  register('chart.set_info', 'Open or close the information popover.', { open: z.boolean() }, 'root',
    (card, { open }) => {
      card.setInfoOpen(open);
      return { open, text: open ? plainText(card.indicator.info) : null };
    }, charts.filter(c => c.card.indicator.info && c.card.indicator.headline));

  register('chart.focus', 'Scroll the dashboard to this chart.', {}, 'root', card => {
    const selector = '[data-indicator-id="' + CSS.escape(card.indicator.id) + '"]';
    const element = document.querySelector(selector);
    if (!element) throw Error('Diagramm nicht verfügbar');
    element.scrollIntoView({ block: 'center' });
    return { headline: card.indicator.headline };
  });
}
