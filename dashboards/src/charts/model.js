// Turns a stored chart config (Highcharts options from the original site) + its CSV into a fully laid-out
// chart model: plot box, axes with ticks and labels, series geometry, legend. Rendering is done in Chart.jsx.
import { THEME, dashArray } from './theme.js';
import { textWidth, wrapText } from './measure.js';
import { linearAxis, datetimeAxis, MS } from './ticks.js';
import { defaultAxisLabel, formatTemplate, callFn, localParts } from './format.js';
import { TICK_OVERRIDES } from './tickOverrides.js';

const asArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const stripHtml = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

// Europe/Berlin offset (ms) at a timestamp
export function tzOffset(ts) {
  const p = localParts(ts);
  return Date.UTC(p.year, p.month, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}

/* ------------------------------------------------------------------ CSV */

export function parseCsv(text, delimiter = ';') {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => l.length);
  const header = (lines.shift() || '').split(delimiter);
  const rows = lines.map((l) => l.split(delimiter));
  return { header, rows };
}

const parseNumber = (v) => {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === '' || s === 'null' || s === 'NaN') return null;
  let n = Number(s);
  if (!Number.isFinite(n) && /^-?\d+,\d+$/.test(s)) n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/* ------------------------------------------------------------------ series */

export function buildSeries(cfg, csv) {
  const chartType = cfg.chart?.type || 'line';
  const xAxisCfg = asArray(cfg.xAxis)[0] || {};
  const isCategory = xAxisCfg.type === 'category' || (csv.rows.length && parseNumber(csv.rows[0][0]) === null);
  const mapping = cfg.data?.seriesMapping || (cfg.series || []).map((_, i) => ({ x: 0, y: i + 1 }));
  const categories = isCategory ? csv.rows.map((r) => String(r[0] ?? '').trim()) : null;
  // data.seriesMapping[k] belongs to the k-th series in `index` order (that is how the original pairs CSV columns
  // with series; verified against the original pages)
  const rank = new Map((cfg.series || []).map((s, i) => [i, { i, order: typeof s.index === 'number' ? s.index : i }])
    .sort((a, b) => a[1].order - b[1].order || a[1].i - b[1].i).map(([i], k) => [i, k]));
  const series = (cfg.series || []).map((s, i) => {
    const m = mapping[rank.get(i)] || { x: 0, y: rank.get(i) + 1 };
    const type = s.type || chartType;
    let points = csv.rows.map((r, ri) => ({ x: isCategory ? ri : parseNumber(r[m.x ?? 0]), y: parseNumber(r[m.y]), index: ri }))
      .filter((p) => p.x !== null);
    if (!isCategory) points.sort((a, b) => a.x - b.x);
    const vs = s.custom?.visibilitySymbol;
    return {
      index: i,
      order: typeof s.index === 'number' ? s.index : i,
      id: s.id,
      name: s.custom?.name ?? s.name ?? `Reihe ${i + 1}`,
      rawName: s.name,
      userOptions: s,
      type,
      color: s.color || THEME.colors[i % THEME.colors.length],
      yAxis: s.yAxis || 0,
      visibleInitially: s.visible !== false,
      dashStyle: s.dashStyle,
      csvColumn: csv.header[m.y],
      markerOption: vs === 'Mouseover' || vs === undefined ? false : s.marker?.enabled,
      hoverMarker: s.marker?.states?.hover?.enabled !== false,
      markerSymbol: s.marker?.symbol || THEME.markerSymbols[i % THEME.markerSymbols.length],
      points,
    };
  });
  return { series, categories, isCategory, chartType };
}

/* ------------------------------------------------------------------ helpers */

function axisLabelText(axisCfg, value, ctx) {
  const labels = axisCfg.labels || {};
  if (labels.formatter) {
    const r = callFn(labels.formatter, { value, axis: ctx.axis, isFirst: ctx.isFirst, isLast: ctx.isLast, pos: value }, null);
    if (r !== null && r !== undefined) return String(r);
  }
  if (labels.format) return formatTemplate(labels.format, { value });
  if (ctx.dateFormat) return formatTemplate(`{value:${ctx.dateFormat}}`, { value });
  return defaultAxisLabel(value);
}

const DATE_LABEL_FORMATS = { second: '%H:%M:%S', minute: '%H:%M', hour: '%H:%M', day: '%e. %b', week: '%e. %b', month: "%b '%y", year: '%Y' };

function stackValues(seriesList, percent) {
  // returns Map(seriesIndex -> [{x, y0, y1}]) for the given visible stacked series, in drawing order
  const totals = new Map();
  for (const s of seriesList) for (const p of s.points) if (p.y !== null) totals.set(p.x, (totals.get(p.x) || 0) + (percent ? Math.abs(p.y) : 0));
  const pos = new Map(), neg = new Map();
  const out = new Map();
  // Highcharts stacks series in reverse order (last series at the bottom) → reversedStacks: first series on top
  for (const s of [...seriesList].reverse()) {
    const arr = [];
    for (const p of s.points) {
      let y = p.y;
      if (y === null) { arr.push({ x: p.x, y0: null, y1: null, y: null }); continue; }
      if (percent) y = totals.get(p.x) ? (y / totals.get(p.x)) * 100 : 0;
      const base = y >= 0 ? pos : neg;
      const y0 = base.get(p.x) || 0;
      const y1 = y0 + y;
      base.set(p.x, y1);
      arr.push({ x: p.x, y0, y1, y: p.y, pct: percent ? y : undefined, index: p.index });
    }
    out.set(s.index, arr);
  }
  return out;
}

/* ------------------------------------------------------------------ legend */

function layoutLegend(items, chartWidth) {
  const L = THEME.legend;
  const spacingBoxWidth = chartWidth - THEME.spacing.left - THEME.spacing.right;
  const maxLegendWidth = spacingBoxWidth - 2 * L.padding;
  const itemExtraWidth = L.symbolWidth + L.symbolPadding + L.itemDistance;
  const textMax = spacingBoxWidth - itemExtraWidth;
  for (const it of items) {
    it.lines = wrapText(it.name, textMax, L.fontSize);
    it.textWidth = Math.max(...it.lines.map((l) => textWidth(l, L.fontSize)));
    it.itemWidth = it.textWidth + L.symbolWidth + L.symbolPadding + L.itemDistance;
    it.itemHeight = it.lines.length * L.lineHeight;
  }
  const maxItemWidth = Math.max(0, ...items.map((i) => i.itemWidth));
  const totalItemWidth = items.reduce((a, i) => a + i.itemWidth, 0);
  const alignColumns = totalItemWidth > maxLegendWidth;
  let itemX = L.padding, itemY = L.padding - 5, lastLineHeight = 0, lastItemY = 0, offsetWidth = 0;
  for (const it of items) {
    const w = alignColumns ? maxItemWidth : it.itemWidth;
    if (itemX - L.padding + w > maxLegendWidth) {
      itemX = L.padding;
      if (lastLineHeight) itemY += L.itemMarginTop + lastLineHeight + L.itemMarginBottom;
      lastLineHeight = 0;
    }
    lastItemY = L.itemMarginTop + itemY + L.itemMarginBottom;
    lastLineHeight = Math.max(it.itemHeight, lastLineHeight);
    it.x = itemX;
    it.y = itemY;
    itemX += w;
    offsetWidth = Math.max(itemX - L.padding - L.itemDistance + L.padding, offsetWidth);
  }
  const width = items.length ? offsetWidth + L.padding : 0;
  let contentHeight = lastItemY + lastLineHeight;
  // Highcharts Legend.handleOverflow: a horizontal bottom legend may use at most half of the spacing box;
  // longer legends are clipped and get a pager (arrows + "1/2")
  const spaceHeight = (THEME.height - THEME.spacing.top - THEME.spacing.bottom - L.padding) / 2;
  let paging = null;
  if (items.length && contentHeight > spaceHeight) {
    const clipHeight = Math.max(spaceHeight - 20 - L.padding, 0);
    const pages = [];
    let lastY;
    items.forEach((it, i) => {
      const y = it.y, h = it.itemHeight;
      if (!pages.length || (y - pages[pages.length - 1] > clipHeight && (lastY || y) !== pages[pages.length - 1])) pages.push(lastY || y);
      if (i === items.length - 1 && y + h - pages[pages.length - 1] > clipHeight && y > pages[pages.length - 1]) pages.push(y);
      if (y !== lastY) lastY = y;
    });
    paging = { clipY: L.padding - 2, clipHeight, pages, initialItemY: L.padding - 5, navY: clipHeight + L.padding + 7 };
    contentHeight = spaceHeight;
  }
  const height = items.length ? contentHeight + L.padding : 0;
  return { items, width, height, paging, x: THEME.spacing.left + (spacingBoxWidth - width) / 2 };
}

/* ------------------------------------------------------------------ main layout */

export function layoutChart(cfg, data, width, visibility, csvPath) {
  const H = THEME.height;
  const W = Math.max(200, Math.round(width));
  const sp = THEME.spacing;
  const inverted = cfg.chart?.type === 'bar' || !!cfg.chart?.inverted;
  const { series: allSeries, categories, isCategory } = data;
  const series = allSeries.map((s) => ({ ...s, visible: visibility ? visibility[s.index] !== false : s.visibleInitially }));
  // Highcharts orders series (legend, drawing, stacking, column slots) by their `index` option
  const ordered = [...series].sort((a, b) => a.order - b.order || a.index - b.index);
  const visible = ordered.filter((s) => s.visible);
  const xCfg = asArray(cfg.xAxis)[0] || {};
  const yCfgs = asArray(cfg.yAxis).length ? asArray(cfg.yAxis) : [{}];
  const plotOptions = cfg.plotOptions || {};
  const stackingOf = (type) => plotOptions[type]?.stacking || plotOptions.series?.stacking || null;
  const isColumnLike = (t) => t === 'column' || t === 'bar';
  const hasColumns = visible.some((s) => isColumnLike(s.type));

  /* ---- stacks */
  const stacks = {};
  for (const type of ['area', 'column', 'bar']) {
    const st = stackingOf(type);
    if (!st) continue;
    for (let ax = 0; ax < yCfgs.length; ax++) {
      const group = visible.filter((s) => s.type === type && s.yAxis === ax);
      if (group.length) {
        const vals = stackValues(group, st === 'percent');
        for (const [k, v] of vals) stacks[k] = { values: v, percent: st === 'percent' };
      }
    }
  }

  /* ---- legend (bottom, centered) */
  const legendItems = ordered.map((s) => ({ index: s.index, name: s.name, type: s.type, visible: s.visible, color: s.color, dashStyle: s.dashStyle, series: s }));
  const legend = layoutLegend(legendItems, W);
  legend.y = H - sp.bottom - legend.height;

  /* ---- x extremes */
  let xMin = Infinity, xMax = -Infinity, closest = Infinity;
  const xsAll = [];
  for (const s of visible) for (const p of s.points) { if (p.x < xMin) xMin = p.x; if (p.x > xMax) xMax = p.x; xsAll.push(p.x); }
  if (!isFinite(xMin)) { for (const s of series) for (const p of s.points) { xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x); xsAll.push(p.x); } }
  const uniq = [...new Set(xsAll)].sort((a, b) => a - b);
  for (let i = 1; i < uniq.length; i++) closest = Math.min(closest, uniq[i] - uniq[i - 1]);
  if (!isFinite(closest)) closest = isCategory ? 1 : MS.year;
  if (isCategory) { xMin = 0; xMax = Math.max(0, categories.length - 1); closest = 1; }
  const pointRange = hasColumns ? closest : 0;

  /* ---- y extremes per axis */
  const yExt = yCfgs.map(() => ({ min: Infinity, max: -Infinity, hasThresholdHard: false, n: 0 }));
  for (const s of visible) {
    const e = yExt[s.yAxis] || yExt[0];
    const st = stacks[s.index];
    for (const p of st ? st.values : s.points) {
      const vals = st ? [p.y0, p.y1] : [p.y];
      for (const v of vals) if (v !== null && v !== undefined) { e.min = Math.min(e.min, v); e.max = Math.max(e.max, v); e.n++; }
    }
    if (isColumnLike(s.type) || s.type === 'area') e.hasThresholdHard = true;
  }

  /* ---- vertical layout */
  const plotTop = cfg.chart?.marginTop ?? sp.top;
  const legendBlock = legend.items.length ? legend.height + THEME.legend.margin : 0;
  const labelLine = 16; // fontMetrics(13px).h

  // x-axis (or category axis) label block height, estimated before widths are known
  // chart.alignTicks: y axes that all carry visible series get the same number of ticks
  const axesWithSeries = yCfgs.map((_, i) => visible.some((s) => (s.yAxis || 0) === i));
  const alignTicks = cfg.chart?.alignTicks !== false && axesWithSeries.filter(Boolean).length > 1;
  const override = TICK_OVERRIDES[csvPath];
  const computeY = (len, i) => {
    const yc = yCfgs[i] || {};
    const e = yExt[i];
    if (override?.[i] && (!visibility || visibility.every((v, k) => v === allSeries[k].visibleInitially))) {
      const t = override[i];
      return { min: t[0], max: t[t.length - 1], ticks: t, tickInterval: t[1] - t[0] };
    }
    if (!e.n && yc.min == null && yc.max == null) return null;
    const stackPct = visible.some((s) => s.yAxis === i && stacks[s.index]?.percent);
    return linearAxis({
      dataMin: e.n ? e.min : NaN, dataMax: e.n ? e.max : NaN, len,
      min: yc.min ?? (stackPct ? 0 : null), max: yc.max ?? (stackPct ? 100 : null),
      tickInterval: yc.tickInterval === 'undefined' ? null : yc.tickInterval,
      threshold: 0, softThreshold: !e.hasThresholdHard,
      allowDecimals: yc.allowDecimals ?? false,
      startOnTick: yc.startOnTick ?? true, endOnTick: yc.endOnTick ?? true,
      tickAmount: alignTicks && axesWithSeries[i] ? Math.ceil(len / 72) + 1 : null,
    });
  };

  const yLabelTexts = (ax, i) => (ax ? ax.ticks.map((t, k) => axisLabelText(yCfgs[i] || {}, t, { isFirst: k === 0, isLast: k === ax.ticks.length - 1 })) : []);

  let plotLeft, plotRight, plotBottom, yAxes, xAxis, xLabelLines = 1;
  // iterate twice like Highcharts getMargins (labels depend on ticks depend on lengths)
  let plotHeight = H - plotTop - sp.bottom - legendBlock - 30;
  let plotWidth = W - sp.left - sp.right - 40;
  for (let iter = 0; iter < 3; iter++) {
    if (!inverted) {
      yAxes = yCfgs.map((_, i) => computeY(plotHeight, i));
      const offsets = { left: 0, right: 0 };
      yAxes.forEach((ax, i) => {
        if (!ax) return;
        const opp = !!yCfgs[i].opposite;
        const texts = yLabelTexts(ax, i);
        ax.labelTexts = texts;
        const maxW = Math.max(0, ...texts.map((t) => textWidth(t, THEME.labelFontSize)));
        ax.labelWidth = maxW;
        let off = maxW + THEME.labelDistance;
        ax.labelOffset = off;
        const yt = yCfgs[i].title;
        if (yt?.reserveSpace && stripHtml(yt.text)) off = Math.max(off, textWidth(stripHtml(yt.text), 16) + (yt.offset != null ? 0 : 10));
        ax.offset = off;
        if (opp) offsets.right = Math.max(offsets.right, off); else offsets.left = Math.max(offsets.left, off);
      });
      plotLeft = sp.left + Math.ceil(offsets.left);
      plotRight = W - sp.right - Math.ceil(offsets.right);
      plotWidth = plotRight - plotLeft;
      // x axis
      xAxis = computeX(plotWidth);
      xLabelLines = Math.max(1, ...xAxis.labels.map((l) => l.lines.length));
      const hasLabelText = xAxis.labels.some((l) => l.lines.some((t) => t.trim()));
      const xBlock = xAxis.labelsEnabled && hasLabelText ? THEME.labelDistance + labelLine + (xLabelLines - 1) * labelLine - 1 : 0;
      plotBottom = H - sp.bottom - legendBlock - xBlock;
      plotHeight = plotBottom - plotTop;
    } else {
      // bar chart: categories on the left, values along the bottom
      xAxis = computeX(plotHeight);
      const maxW = Math.max(0, ...xAxis.labels.map((l) => Math.max(...l.lines.map((t) => textWidth(t, THEME.labelFontSize)))));
      plotLeft = sp.left + Math.ceil(maxW + THEME.labelDistance);
      plotRight = W - sp.right;
      plotWidth = plotRight - plotLeft;
      yAxes = yCfgs.map((_, i) => computeY(plotWidth, i));
      yAxes.forEach((ax, i) => { if (ax) ax.labelTexts = yLabelTexts(ax, i); });
      plotBottom = H - sp.bottom - legendBlock - (THEME.labelDistance + labelLine - 1);
      plotHeight = plotBottom - plotTop;
    }
  }

  function computeX(len) {
    const labelsEnabled = xCfg.labels?.enabled !== false;
    if (isCategory) {
      const n = categories.length;
      const min = hasColumns ? -0.5 : 0, max = hasColumns ? n - 0.5 : n - 1;
      const span = max - min || 1;
      const slot = len / Math.max(n, 1);
      let positions = categories.map((_, i) => i);
      const redundant = plotOptions.series?.custom?.hideRedundantXLabels;
      if (redundant) positions = hideRedundant(series, visible, positions) || positions;
      const labels = positions.map((i) => {
        const text = axisLabelText(xCfg, categories[i], {}) ;
        const raw = xCfg.labels?.formatter || xCfg.labels?.format ? text : categories[i];
        const lines = inverted ? wrapText(raw, W * 0.33, THEME.labelFontSize) : wrapText(raw, Math.max(slot - 10, 20), THEME.labelFontSize);
        return { pos: i, lines };
      });
      const ticks = [];
      for (let i = 0; i <= n; i++) ticks.push(i - 0.5);
      return { type: 'category', min, max, span, len, labels, ticks, labelsEnabled, categories };
    }
    // Highcharts x axis: minPadding/maxPadding 0.01, except when columns give the axis a point range
    const pad = (xMax - xMin) * 0.01; // applied on the first render even with columns (axisPointRange not yet set)
    const padding = pointRange ? pointRange / 2 : 0;
    const min = xMin - pad, max = xMax + pad;
    const dt = xCfg.type !== 'linear';
    if (dt) {
      const axis = datetimeAxis({ min, max, len, minTickInterval: closest, tzOffset, minPointOffset: padding });
      let ticks = axis.ticks;
      if (plotOptions.series?.custom?.hideRedundantXLabels) {
        const redundantTicks = hideRedundant(series, visible);
        if (redundantTicks) ticks = redundantTicks;
      }
      const dateFmt = DATE_LABEL_FORMATS[axis.unitName];
      const labels = ticks.map((t, k) => ({ pos: t, lines: [axisLabelText(xCfg, t, { dateFormat: dateFmt, isFirst: k === 0, isLast: k === ticks.length - 1 })] }));
      return { type: 'datetime', min: min - padding, max: max + padding, dataMin: xMin, dataMax: xMax, span: (max - min) + 2 * padding || 1, len, labels, ticks, labelsEnabled, unit: axis.unitName };
    }
    const axis = linearAxis({ dataMin: min, dataMax: max, len, isX: true });
    const labels = axis.ticks.map((t) => ({ pos: t, lines: [axisLabelText(xCfg, t, {})] }));
    return { type: 'linear', min: axis.min - padding, max: axis.max + padding, span: (axis.max - axis.min) + 2 * padding || 1, len, labels, ticks: axis.ticks, labelsEnabled };
  }

  /* ---- scales */
  const plot = { x: plotLeft, y: plotTop, w: plotWidth, h: plotHeight };
  const xLen = inverted ? plot.h : plot.w;
  const xToPx = (x) => ((x - xAxis.min) / (xAxis.max - xAxis.min || 1)) * xLen; // relative to plot origin along x axis
  const yToPx = (ax, v) => {
    const a = yAxes[ax] || yAxes.find(Boolean);
    if (!a) return 0;
    const len = inverted ? plot.w : plot.h;
    const r = (v - a.min) / (a.max - a.min || 1);
    return inverted ? r * len : len - r * len;
  };
  xAxis.toPx = xToPx;

  /* ---- series geometry (in plot coordinates; inverted charts are transformed at render time) */
  const columnSeries = visible.filter((s) => isColumnLike(s.type));
  const colGroups = [];
  for (const s of columnSeries) {
    const st = stackingOf(s.type);
    const key = st ? `stack-${s.type}-${s.yAxis}` : `s${s.index}`;
    if (!colGroups.includes(key)) colGroups.push(key);
    s.colKey = key;
  }
  const C = THEME.column;
  const categoryWidth = Math.min(Math.abs(xLen / (xAxis.max - xAxis.min || 1)) * (pointRange || 1), xLen);
  const groupPadding = categoryWidth * C.groupPadding;
  const groupWidth = categoryWidth - 2 * groupPadding;
  const pointOffsetWidth = groupWidth / (colGroups.length || 1);
  const pointWidth = pointOffsetWidth * (1 - 2 * C.pointPadding);
  const pointPad = (pointOffsetWidth - pointWidth) / 2;

  // closest distance in px (marker auto-enable threshold)
  const closestPx = isFinite(closest) ? Math.abs(xToPx(xAxis.min + closest) - xToPx(xAxis.min)) : 100;

  const geo = series.map((s) => {
    const g = { ...s };
    const st = stacks[s.index];
    if (!s.visible) { g.hidden = true; }
    const yAx = yAxes[s.yAxis] ? s.yAxis : yAxes.findIndex(Boolean);
    const pts = (st ? st.values : s.points.map((p) => ({ ...p, y1: p.y, y0: 0 }))).map((p) => ({
      ...p,
      px: xToPx(p.x),
      py: p.y1 === null || p.y1 === undefined ? null : yToPx(yAx, p.y1),
      py0: p.y0 === null || p.y0 === undefined ? null : yToPx(yAx, p.y0),
    }));
    g.points = pts;
    g.markersOn = s.type !== 'column' && s.type !== 'bar' && s.type !== 'area' &&
      (s.markerOption ?? (closestPx > 2 * THEME.markerRadius));
    g.dash = dashArray(s.dashStyle, THEME.lineWidth);
    if (isColumnLike(s.type)) {
      const colIndex = colGroups.indexOf(s.colKey);
      const offset = pointPad + groupPadding + colIndex * pointOffsetWidth - categoryWidth / 2;
      const thr = yToPx(yAx, Math.max(Math.min(0, yAxes[yAx]?.max ?? 0), yAxes[yAx]?.min ?? 0));
      const bw = C.borderWidth;
      g.rects = pts.filter((p) => p.py !== null).map((p) => {
        // Highcharts: don't draw too thin bars (barW = max(pointWidth, 1 + 2 * borderWidth))
        let x = p.px + offset, w = Math.max(pointWidth, 1 + 2 * bw);
        const top = st ? p.py : p.py, bottom = st ? p.py0 : thr;
        let y = Math.min(top, bottom), h = Math.abs(bottom - top);
        // Highcharts crispCol
        const xCrisp = -(bw % 2 ? 0.5 : 0), yCrisp = bw % 2 ? 0.5 : 1;
        const right = Math.round(x + w) + xCrisp; x = Math.round(x) + xCrisp; w = right - x;
        const bottomR = Math.round(y + h) + yCrisp; y = Math.round(y) + yCrisp; h = bottomR - y;
        return { x, y, w, h, point: p, positive: (p.y1 ?? 0) >= (p.y0 ?? 0) };
      });
    }
    return g;
  });

  // rounded end only on the outermost column of a stack
  for (const key of colGroups.filter((k) => k.startsWith('stack-'))) {
    const members = geo.filter((g) => g.colKey === key && !g.hidden);
    const topIdx = new Map();
    for (const g of members) for (const r of g.rects) {
      const prev = topIdx.get(r.point.x);
      if (!prev || r.point.y1 > prev.r.point.y1) topIdx.set(r.point.x, { g, r });
    }
    for (const g of members) for (const r of g.rects) r.rounded = topIdx.get(r.point.x)?.r === r;
  }
  for (const g of geo) if (g.rects && !g.colKey?.startsWith('stack-')) g.rects.forEach((r) => { r.rounded = true; });

  /* ---- axis titles */
  const yTitles = yCfgs.map((yc, i) => {
    const t = stripHtml(yc.title?.text);
    if (!t) return null;
    const ax = yAxes[i];
    const opp = !!yc.opposite;
    const ty = plotTop + (yc.title?.y ?? 0);
    const reserve = !!yc.title?.reserveSpace;
    const x = reserve ? (opp ? plotRight : plotLeft) : opp ? plotRight + (ax?.labelOffset ?? 0) : plotLeft - (ax?.labelOffset ?? 0);
    return { text: t, x: Math.max(x + (yc.title?.x ?? 0), 0), y: ty, anchor: (yc.title?.textAlign || (opp ? 'right' : 'left')) === 'right' ? 'end' : 'start' };
  }).filter(Boolean);

  /* ---- plot lines */
  const plotLines = [];
  yCfgs.forEach((yc, i) => {
    for (const pl of yc.plotLines || []) {
      if (pl.value == null || !yAxes[i]) continue;
      plotLines.push({ axis: 'y', pos: yToPx(i, pl.value), color: pl.color || '#808080', width: pl.width || 1,
        label: stripHtml(pl.label?.text), labelAlign: pl.label?.align || 'left', labelX: pl.label?.x ?? 0, dash: dashArray(pl.dashStyle, pl.width || 1) });
    }
  });
  for (const pl of xCfg.plotLines || []) {
    if (pl.value == null) continue;
    plotLines.push({ axis: 'x', pos: xToPx(pl.value), color: pl.color || '#808080', width: pl.width || 1,
      label: stripHtml(pl.label?.text), labelAlign: pl.label?.align || 'left', labelX: pl.label?.x ?? 0, dash: dashArray(pl.dashStyle, pl.width || 1) });
  }

  return {
    width: W, height: H, inverted, plot, xAxis, yAxes, yCfgs, xCfg, series: geo, legend, yTitles, plotLines,
    categories, isCategory, pointRange, closest, chartType: cfg.chart?.type || 'line', stacks,
  };
}

function hideRedundant(series, visible) {
  // Port of the site's handleHideRedundantXLabels (runs on chart load). Only visible series have point
  // objects at that time; if some x value has a falsy y in every series, labels are drawn only where data exists.
  const xs = series[0]?.points.map((p) => p.x) || [];
  const counts = new Map();
  for (const s of visible) for (const p of s.points) if (!p.y) counts.set(p.x, (counts.get(p.x) || 0) + 1);
  const keep = new Set(xs);
  for (const [x, c] of counts) if (c === series.length) keep.delete(x);
  if (keep.size >= xs.length) return null; // nothing redundant → regular ticks
  const out = [];
  for (const s of visible) for (const p of s.points) if (p.y !== null) out.push(p.x);
  return [...new Set(out)].sort((a, b) => a - b);
}
