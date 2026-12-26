import { createVacpRefBuilder } from '@ethivia/vacp-sdk';
import { SITES } from '@replica/data.js';
import { visibleColumns } from './data.js';

export function plainText(html) {
  const box = document.createElement('template');
  box.innerHTML = String(html ?? '').replace(/<br\s*\/?>|<\/div>/gi, ' ');
  box.content.querySelectorAll('style, script').forEach(node => node.remove());
  return box.content.textContent.replace(/\s+/g, ' ').trim();
}

function axes(config) {
  return [config ?? []].flat().map(axis => plainText(axis.title?.text));
}

function metadata({ indicator, data }) {
  const { chart, widgets } = indicator;
  const { config } = chart;
  return {
    title: plainText(config.title?.text),
    x: { type: chart.xType, titles: axes(config.xAxis) },
    y: axes(config.yAxis),
    axisLabels: (config.yAxis ?? []).map(axis => ({
      operation: axis.labels?.formatterIdentifier, factor: axis.labels?.mathPow,
    })),
    tooltip: { operation: config.tooltip?.mathOperation, factor: config.tooltip?.mathPow,
      suffix: config.tooltip?.valueSuffix, decimals: config.tooltip?.valueDecimals },
    series: data.series.map(s => ({
      index: s.index, name: s.name, mark: s.type, yAxis: s.yAxis,
      column: s.csvColumn, color: s.color, dashStyle: s.dashStyle,
      stacking: config.plotOptions?.[s.type]?.stacking ?? config.plotOptions?.series?.stacking,
    })),
    kpis: (widgets ?? []).map(w => ({
      label: w.text, value: w.value, unit: w.unit, direction: w.hasArrow ? w.arrowDirection : undefined,
    })),
  };
}

export function createProjection(page) {
  const { site, slug, longTitle, description } = page.dashboard;
  const appId = 'dashboard-deutschland';
  const viewId = site + '/' + slug;
  const app = 'vacp://' + appId;
  const view = createVacpRefBuilder({ appId, viewId }).root;
  const nodes = [
    { ref: app, kind: 'App', layer: 'ViewLayer', title: SITES[site].name },
    { ref: view, kind: 'View', layer: 'ViewLayer', title: longTitle, description: plainText(description),
      data: { snapshotDate: page.snapshotDate } },
  ];
  const edges = [{ from: app, to: view, kind: 'contains' }];
  const charts = page.cards.filter(c => c.data).map((card, index) => {
    const { id, headline, info } = card.indicator;
    const { root, ref } = createVacpRefBuilder({ appId, viewId, vizId: id });
    const handle = ref('data/rows');
    const legend = ref('legend');
    const hover = ref('selection/hover');
    const table = 'chart_' + index;
    const children = [
      { ref: legend, kind: 'Legend', layer: 'ConfigLayer', title: 'Datenreihen' },
      { ref: hover, kind: 'Selection', layer: 'InteractionFeedbackLayer', title: 'Tooltip' },
      { ref: handle, kind: 'DataHandle', layer: 'DataLayer', title: headline,
        description: 'vacp_handle: erste Spalte und sichtbare Datenreihen. vacp_all: alle Originalspalten der CSV. ' +
          (card.data.isCategory ? 'Erste Spalte: Kategorie.' : 'Erste Spalte: Unixzeit in Millisekunden.'),
        data: { table, csv: card.indicator.chart.csv } },
    ];
    nodes.push({ ref: root, kind: 'Visualization', layer: 'VisualizationLayer', title: headline,
      description: plainText(info), data: metadata(card) }, ...children);
    edges.push({ from: view, to: root, kind: 'contains' },
      ...children.map(child => ({ from: root, to: child.ref, kind: 'contains' })),
      { from: legend, to: handle, kind: 'controls' });
    return { card, root, handle, legend, hover, table };
  });

  function project() {
    const state = {};
    for (const { card, root, handle, legend, hover } of charts) {
      const current = card.read();
      state[root] = { kind: 'Visualization', infoOpen: current.infoOpen, menuOpen: current.menuOpen };
      state[legend] = { kind: 'Legend', visibility: current.visibility, page: current.legendPage };
      state[hover] = { kind: 'Selection', x: current.hover?.x ?? null,
        tooltip: current.hover ? plainText(card.tooltipHtml()) : null };
      state[handle] = { kind: 'DataHandle', visibleColumns: visibleColumns(card),
        rowCount: card.table.rows.length };
    }
    return { graph: { nodes, edges }, state };
  }
  return { charts, project, source: {
    id: 'vacp-source://' + appId + '/' + viewId, type: 'react-dashboard', title: longTitle,
  } };
}
