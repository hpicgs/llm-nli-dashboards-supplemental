import { buildSeries, parseCsv } from '../../../dashboards/src/charts/model.js';

function createCard(indicator, csv, parsed, notify, record) {
  const { chart } = indicator;
  let data, table;
  if (chart) {
    const delimiter = chart.config.data?.itemDelimiter || ';';
    const key = chart.csv + ':' + delimiter;
    if (!parsed.has(key)) parsed.set(key, parseCsv(csv[chart.csv], delimiter));
    table = parsed.get(key);
    data = buildSeries(chart.config, table);
    if (data.series.length !== chart.series.length || chart.series.some((s, i) =>
      table.header[s.csvColumnIndex] !== s.csvColumn || data.series[i].csvColumn !== s.csvColumn)) {
      throw Error('Ungültige Spaltenzuordnung: ' + chart.csv);
    }
  }
  let tooltip;
  let state = {
    visibility: data?.series.map(s => s.visibleInitially) ?? [],
    hover: null, legendPage: 1, infoOpen: false, menuOpen: false,
  };
  function update(patch) {
    state = { ...state, ...patch };
    notify();
  }
  return {
    indicator, data, table, record,
    read: () => state,
    bindTooltip(format) {
      tooltip = format;
      return () => { tooltip = undefined; };
    },
    tooltipHtml: () => state.hover ? tooltip?.(state.hover.x) : null,
    setVisibility(index, visible) {
      if (!Number.isInteger(index) || index < 0 || index >= state.visibility.length || typeof visible !== 'boolean') {
        throw Error('Ungültige Datenreihe');
      }
      if (state.visibility[index] === visible) return;
      const visibility = state.visibility.with(index, visible);
      update({ visibility, hover: null });
    },
    setHover(x) {
      if (x === state.hover?.x || (x === null && !state.hover)) return;
      if (x !== null && !data?.series.some((s, i) =>
        state.visibility[i] && s.points.some(p => p.x === x && p.y !== null))) {
        throw Error('Ungültiger Datenpunkt');
      }
      update({ hover: x === null ? null : { x } });
    },
    setLegendPage: legendPage => update({ legendPage }),
    setInfoOpen: infoOpen => update({ infoOpen }),
    setMenuOpen: menuOpen => update({ menuOpen }),
  };
}

export function createDashboard(page) {
  const listeners = new Set();
  const notify = () => listeners.forEach(fn => fn());
  const subscribe = fn => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };
  let onInteraction;
  const record = message => onInteraction?.(message);
  const parsed = new Map();
  const cards = page.dashboard.indicators.map(indicator => ({
    ...createCard(indicator, page.csv, parsed, notify, record), subscribe,
  }));
  return {
    ...page, cards, subscribe,
    onHumanInteraction(handler) {
      onInteraction = handler;
      return () => { onInteraction = undefined; };
    },
  };
}
