// SVG renderer (React + d3-shape) for the chart model. Class names follow Highcharts so the markup is
// comparable with the original pages (used by the screenshot / verification scripts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { line as d3line, area as d3area } from 'd3';
import { THEME } from './theme.js';
import { layoutChart } from './model.js';
import { callFn, numberFormat, dateFormat } from './format.js';
import { textWidth } from './measure.js';

const LEG = THEME.legend;

function markerPath(symbol, x, y, r) {
  switch (symbol) {
    case 'square': return `M ${x - r} ${y - r} L ${x + r} ${y - r} L ${x + r} ${y + r} L ${x - r} ${y + r} Z`;
    case 'diamond': return `M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z`;
    case 'triangle': return `M ${x} ${y - r} L ${x + r} ${y + r} L ${x - r} ${y + r} Z`;
    case 'triangle-down': return `M ${x - r} ${y - r} L ${x + r} ${y - r} L ${x} ${y + r} Z`;
    default: return `M ${x - r} ${y} A ${r} ${r} 0 1 1 ${x + r} ${y} A ${r} ${r} 0 1 1 ${x - r} ${y} Z`;
  }
}

// legend marker shapes exactly as patched by the original site (24 x 24 box)
const LEGEND_MARKERS = {
  triangle: 'M 12 5.5 L 18.5 18.5 L 5.5 18.5 Z',
  square: 'M 6 5.5 L 19 5.5 L 19 18.5 L 6 18.5 Z',
  circle: 'M 12 12 m -6.5 0 a 6.5 6.5 0 1 0 13 0 a 6.5 6.5 0 1 0 -13 0',
  diamond: 'M 12 5.5 L 18.5 12 L 12 18.5 L 5.5 12 Z',
  'triangle-down': 'M 5.5 5.5 L 18.5 5.5 L 12 18.8 Z',
};

function columnPath(x, y, w, h, r, inverted, rounded) {
  // rounded corners at the end of the column (Highcharts 11 borderRadius "end")
  r = rounded ? Math.min(r, w / 2, h) : 0;
  if (!inverted) {
    return `M ${x + r} ${y} L ${x + w - r} ${y} A ${r} ${r} 0 0 1 ${x + w} ${y + r} L ${x + w} ${y + h} L ${x} ${y + h} L ${x} ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
  }
  // inverted: (x,y,w,h) are already screen coordinates; round the right end
  return `M ${x} ${y} L ${x + w - r} ${y} A ${r} ${r} 0 0 1 ${x + w} ${y + r} L ${x + w} ${y + h - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} L ${x} ${y + h} Z`;
}

function defaultTooltip(ctx, model) {
  const head = model.isCategory ? ctx.x : dateFormat('%e. %B %Y', ctx.x);
  const rows = (ctx.points || [ctx]).map((p) => `<div><span style="display:inline-block;width:10px;height:5px;vertical-align:middle;background-color:${p.color};margin-right:4px"></span><b>${numberFormat(p.y, -1)}</b> ${p.series.name}</div>`);
  return `<span style="display:inline-block;width:100%;text-align:center"><b>${head}</b></span><br>${rows.join('')}`;
}

export default function Chart({ config, data, width, chartId, csvPath }) {
  const [visibility, setVisibility] = useState(() => data.series.map((s) => s.visibleInitially));
  const [hover, setHover] = useState(null);
  const [legendPage, setLegendPage] = useState(1);
  const [fontsReady, setFontsReady] = useState(typeof document === 'undefined' || document.fonts?.status === 'loaded');
  useEffect(() => {
    if (!fontsReady && document.fonts) document.fonts.ready.then(() => setFontsReady(true));
  }, [fontsReady]);

  const model = useMemo(() => (width > 0 && fontsReady ? layoutChart(config, data, width, visibility, csvPath) : null),
    [config, data, width, visibility, fontsReady, csvPath]);
  if (!model) return <div style={{ height: THEME.height }} />;

  const { plot, inverted, xAxis, yAxes, yCfgs, series, legend } = model;
  const toScreen = (px, py) => (inverted ? [plot.x + py, plot.y + px] : [plot.x + px, plot.y + py]);
  const clipId = `clip-${chartId}`;
  const plotBottom = plot.y + plot.h;

  /* ---- hover handling (shared tooltip) */
  const allX = [];
  for (const s of series) if (!s.hidden) for (const p of s.points) if (p.py !== null) allX.push(p);
  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const along = inverted ? my - plot.y : mx - plot.x;
    let best = null;
    for (const p of allX) if (!best || Math.abs(p.px - along) < Math.abs(best.px - along)) best = p;
    if (!best) return setHover(null);
    setHover({ x: best.x, px: best.px });
  };

  let tooltip = null, hoverPoints = [];
  if (hover) {
    for (const s of series) {
      if (s.hidden) continue;
      const p = s.points.find((q) => q.x === hover.x && q.py !== null);
      if (p) hoverPoints.push({ s, p });
    }
    const xVal = model.isCategory ? model.categories[hover.x] : hover.x;
    const mk = ({ s, p }) => ({
      x: xVal, y: p.y, color: s.color, key: xVal, percentage: p.pct,
      series: { name: s.name, color: s.color, type: s.type, userOptions: s.userOptions, options: s.userOptions, index: s.index },
      point: { x: xVal, y: p.y, color: s.color, index: p.index },
    });
    const shared = config.tooltip?.shared !== false;
    const ctx = shared ? { x: xVal, key: xVal, points: hoverPoints.map(mk), y: hoverPoints[0]?.p.y } : hoverPoints[0] ? mk(hoverPoints[0]) : null;
    if (ctx) {
      const html = config.tooltip?.formatter ? callFn(config.tooltip.formatter, ctx, '') || defaultTooltip(ctx, model) : defaultTooltip(ctx, model);
      const [sx] = toScreen(hover.px, 0);
      tooltip = { html, x: inverted ? plot.x + plot.w / 2 : sx, lineX: sx };
    }
  }

  const toggle = (i) => setVisibility((v) => v.map((on, k) => (k === i ? !on : on)));

  /* ---- axis labels */
  const yLabelNodes = [];
  yAxes.forEach((ax, i) => {
    if (!ax || !ax.labelTexts) return;
    const opp = !!yCfgs[i].opposite;
    ax.ticks.forEach((t, k) => {
      const v = (t - ax.min) / (ax.max - ax.min || 1);
      if (!inverted) {
        const y = plot.y + plot.h - v * plot.h;
        yLabelNodes.push(<text key={`y${i}-${k}`} x={opp ? plot.x + plot.w + THEME.labelDistance : plot.x - THEME.labelDistance} y={y + 6}
          textAnchor={opp ? 'start' : 'end'}>{ax.labelTexts[k]}</text>);
      } else {
        const x = plot.x + v * plot.w;
        yLabelNodes.push(<text key={`y${i}-${k}`} x={x} y={plotBottom + THEME.labelDistance + 13} textAnchor="middle">{ax.labelTexts[k]}</text>);
      }
    });
  });

  const gridLines = [];
  yAxes.forEach((ax, i) => {
    if (!ax || yCfgs[i].gridLineWidth === 0) return;
    const w = yCfgs[i].gridLineWidth ?? THEME.yGridWidth;
    ax.ticks.forEach((t, k) => {
      const v = (t - ax.min) / (ax.max - ax.min || 1);
      if (!inverted) {
        const y = Math.round(plot.y + plot.h - v * plot.h) + 0.05;
        gridLines.push(<path key={`g${i}-${k}`} className="highcharts-grid-line" d={`M ${plot.x} ${y} L ${plot.x + plot.w} ${y}`} stroke={THEME.axisColor} strokeWidth={w} fill="none" />);
      } else {
        const x = Math.round(plot.x + v * plot.w) + 0.05;
        gridLines.push(<path key={`g${i}-${k}`} className="highcharts-grid-line" d={`M ${x} ${plot.y} L ${x} ${plotBottom}`} stroke={THEME.axisColor} strokeWidth={w} fill="none" />);
      }
    });
  });

  const xLabelNodes = xAxis.labelsEnabled ? xAxis.labels.map((l, k) => {
    const px = xAxis.toPx(l.pos);
    if (!inverted) {
      // labels.overflow "justify": keep labels inside [spacing.left, width - spacing.right]
      let x = plot.x + px;
      const lw = Math.max(...l.lines.map((t) => textWidth(t, THEME.labelFontSize)));
      if (x + lw / 2 > model.width - THEME.spacing.right) x = model.width - THEME.spacing.right - lw / 2;
      if (x - lw / 2 < THEME.spacing.left) x = THEME.spacing.left + lw / 2;
      return (
        <text key={`x${k}`} x={x} y={plotBottom + THEME.labelDistance + 13} textAnchor="middle">
          {l.lines.map((ln, j) => <tspan key={j} x={x} dy={j ? 16 : 0}>{ln}</tspan>)}
        </text>
      );
    }
    const y = plot.y + px;
    const n = l.lines.length;
    return (
      <text key={`x${k}`} x={plot.x - THEME.labelDistance} y={y + 6 - ((n - 1) * 16) / 2} textAnchor="end">
        {l.lines.map((ln, j) => <tspan key={j} x={plot.x - THEME.labelDistance} dy={j ? 16 : 0}>{ln}</tspan>)}
      </text>
    );
  }) : null;

  // category axes have no tick marks in the original (tickWidth 0)
  const xTicks = !inverted && xAxis.labelsEnabled && xAxis.type !== 'category' ? xAxis.ticks.map((t, k) => {
    const x = Math.round(plot.x + xAxis.toPx(t)) + 0.5;
    if (x < plot.x - 0.5 || x > plot.x + plot.w + 0.5) return null;
    return <path key={`t${k}`} className="highcharts-tick" d={`M ${x} ${plotBottom} L ${x} ${plotBottom + THEME.xTickLength}`} stroke={THEME.axisColor} strokeWidth="1" />;
  }) : null;

  /* ---- series */
  const seriesNodes = series.map((s) => {
    const cls = `highcharts-series highcharts-series-${s.index} highcharts-${s.type}-series`;
    const vis = s.hidden ? 'hidden' : undefined;
    if (s.rects) {
      return (
        <g key={s.index} className={cls} visibility={vis} clipPath={`url(#${clipId})`}>
          {s.rects.map((r, k) => {
            let x = plot.x + r.x, y = plot.y + r.y, w = r.w, h = r.h;
            if (inverted) { x = plot.x + r.y; y = plot.y + r.x; w = r.h; h = r.w; }
            const isHover = hover && r.point.x === hover.x;
            return <path key={k} className="highcharts-point" d={columnPath(x, y, w, h, THEME.column.borderRadius, inverted, r.rounded)}
              fill={s.color} stroke={THEME.column.borderColor} strokeWidth={THEME.column.borderWidth}
              opacity={hover && !isHover && s.type !== 'line' ? 0.3 : 1} />;
          })}
        </g>
      );
    }
    const pts = s.points.filter((p) => p.py !== null);
    const lineGen = d3line().x((p) => toScreen(p.px, p.py)[0]).y((p) => toScreen(p.px, p.py)[1]);
    const connect = config.plotOptions?.series?.connectNulls !== false;
    if (!connect) lineGen.defined((p) => p.py !== null);
    const linePts = connect ? pts : s.points;
    let areaNode = null;
    if (s.type === 'area') {
      const thr = model.stacks[s.index] ? null : (() => { const ax = yAxes[s.yAxis] || yAxes.find(Boolean); const v = (Math.max(0, ax.min) - ax.min) / (ax.max - ax.min || 1); return plot.h - v * plot.h; })();
      const areaGen = d3area().x((p) => plot.x + p.px).y1((p) => plot.y + p.py).y0((p) => plot.y + (p.py0 ?? thr));
      areaNode = <path className="highcharts-area" d={areaGen(pts)} fill={s.color} fillOpacity={THEME.areaFillOpacity} />;
    }
    return (
      <g key={s.index} visibility={vis}>
        <g className={cls} clipPath={`url(#${clipId})`}>
          {areaNode}
          <path className="highcharts-graph" d={lineGen(linePts) || ''} fill="none" stroke={s.color} strokeWidth={THEME.lineWidth}
            strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dash} />
        </g>
        {s.markersOn && (
          <g className={`highcharts-markers highcharts-series-${s.index}`}>
            {pts.map((p, k) => {
              const [x, y] = toScreen(p.px, p.py);
              return <path key={k} className="highcharts-point" d={markerPath(s.markerSymbol, x, y, THEME.markerRadius)} fill={s.color} />;
            })}
          </g>
        )}
      </g>
    );
  });

  /* ---- hover marks */
  const hoverMarks = hover ? hoverPoints.filter(({ s }) => !s.rects && s.hoverMarker).map(({ s, p }) => {
    const [x, y] = toScreen(p.px, p.py);
    return <path key={`h${s.index}`} d={markerPath(s.markersOn ? s.markerSymbol : 'circle', x, y, THEME.markerRadius + 2)} fill={s.color} stroke="#ffffff" strokeWidth="1" />;
  }) : null;

  /* ---- legend (with Highcharts-style paging when it is taller than half the chart) */
  const pg = legend.paging;
  const page = pg ? Math.min(legendPage, pg.pages.length) : 1;
  const scrollY = pg ? -pg.pages[page - 1] + pg.initialItemY : 0;
  const legendClip = `legend-clip-${chartId}`;
  const legendItems = legend.items.map((it) => {
    const s = series[it.index];
    const color = s.hidden ? LEG.hiddenColor : s.color;
    const isLine = !['column', 'bar', 'area'].includes(s.type);
    // the original draws the legend marker before it disables markers for "Mouseover" series
    const showMarker = isLine && s.userOptions.marker?.enabled !== false;
    return (
      <g key={it.index} className={`highcharts-legend-item highcharts-${s.type}-series highcharts-series-${s.index}${s.hidden ? ' highcharts-legend-item-hidden' : ''}`}
        transform={`translate(${it.x},${it.y})`} style={{ cursor: 'pointer' }} onClick={() => toggle(it.index)}>
        {isLine ? (
          <path className="highcharts-graph" d="M 0 12 L 24 12" stroke={color} strokeWidth="3" fill="none"
            strokeLinecap={s.dashStyle !== undefined ? undefined : 'square'} strokeDasharray={s.dash} />
        ) : s.type === 'area' ? (
          <>
            <path className="highcharts-graph" d="M 0 12 L 24 12" stroke={color} strokeWidth="3" fill="none" />
            <path className="highcharts-area" d="M 0 13 L 24 13 L 24 19 L 0 19" fill={color} fillOpacity={THEME.areaFillOpacity} />
          </>
        ) : (
          <rect className="highcharts-point" x={(LEG.symbolWidth - LEG.symbolHeight) / 2} y={6} width={LEG.symbolHeight} height={LEG.symbolHeight} fill={color} />
        )}
        {showMarker && <path className="highcharts-point" d={LEGEND_MARKERS[s.markerSymbol] || LEGEND_MARKERS.circle} fill={color} />}
        <text x={LEG.symbolWidth + LEG.symbolPadding} y={19} style={{ fontSize: LEG.fontSize, fill: s.hidden ? LEG.hiddenColor : LEG.color }}>
          {it.lines.map((ln, j) => <tspan key={j} x={LEG.symbolWidth + LEG.symbolPadding} dy={j ? LEG.lineHeight : 0}>{ln}</tspan>)}
        </text>
        <rect x="0" y="0" width={it.textWidth + LEG.symbolWidth + LEG.symbolPadding} height={it.itemHeight + 4} fill="transparent" />
      </g>
    );
  });
  const pagerText = pg ? `${page}/${pg.pages.length}` : '';
  const pagerW = pg ? pagerText.length * 5.6 : 0;
  const legendNode = (
    <g className="highcharts-legend" transform={`translate(${legend.x},${legend.y})`}>
      <rect className="highcharts-legend-box" x="0" y="0" width={legend.width} height={legend.height} fill="none" />
      {pg && <defs><clipPath id={legendClip}><rect x="0" y={pg.clipY} width="9999" height={pg.clipHeight} /></clipPath></defs>}
      <g clipPath={pg ? `url(#${legendClip})` : undefined}>
        <g transform={`translate(0,${scrollY})`}>{legendItems}</g>
      </g>
      {pg && (
        <g className="highcharts-legend-navigation" transform={`translate(${LEG.padding},${pg.navY})`}>
          <path d="M 6 0 L 12 12 L 0 12 Z" fill={page === 1 ? '#cccccc' : '#0022ff'} style={{ cursor: page === 1 ? 'default' : 'pointer' }}
            onClick={() => setLegendPage(Math.max(1, page - 1))} />
          <text x="15" y="10" style={{ fontSize: '0.8em' }}>{pagerText}</text>
          <path d={`M ${18 + pagerW} 0 L ${30 + pagerW} 0 L ${24 + pagerW} 12 Z`} fill={page === pg.pages.length ? '#cccccc' : '#0022ff'}
            style={{ cursor: page === pg.pages.length ? 'default' : 'pointer' }} onClick={() => setLegendPage(Math.min(pg.pages.length, page + 1))} />
        </g>
      )}
    </g>
  );

  /* ---- plot lines */
  const plotLineNodes = model.plotLines.map((pl, k) => {
    if (pl.axis === 'y') {
      const y = Math.round(inverted ? 0 : plot.y + pl.pos) + 0.5;
      return (
        <g key={`pl${k}`}>
          <path className="highcharts-plot-line" d={`M ${plot.x} ${y} L ${plot.x + plot.w} ${y}`} stroke={pl.color} strokeWidth={pl.width} strokeDasharray={pl.dash} />
          {pl.label && <text className="highcharts-plot-line-label" x={pl.labelAlign === 'right' ? plot.x + plot.w + pl.labelX : plot.x + pl.labelX}
            y={y - 3.5} textAnchor={pl.labelAlign === 'right' ? 'end' : 'start'} style={{ fontSize: '0.8em', fill: pl.color }}>{pl.label}</text>}
        </g>
      );
    }
    const x = Math.round(plot.x + pl.pos) + 0.5;
    return (
      <g key={`pl${k}`}>
        <path className="highcharts-plot-line" d={`M ${x} ${plot.y} L ${x} ${plotBottom}`} stroke={pl.color} strokeWidth={pl.width} strokeDasharray={pl.dash} />
        {pl.label && <text className="highcharts-plot-line-label" x={x + pl.labelX} y={plot.y + 10} style={{ fontSize: '0.8em', fill: pl.color }}>{pl.label}</text>}
      </g>
    );
  });

  return (
    <div className="chart" style={{ position: 'relative', width: model.width, height: model.height }} data-chart-id={chartId}>
      <svg className="highcharts-root" width={model.width} height={model.height} viewBox={`0 0 ${model.width} ${model.height}`}
        style={{ fontFamily: THEME.font, fontSize: 13, color: THEME.textColor, fill: THEME.textColor, display: 'block' }}
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs><clipPath id={clipId}><rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} /></clipPath></defs>
        <rect className="highcharts-background" x="0" y="0" width={model.width} height={model.height} fill="white" />
        <rect className="highcharts-plot-background" x={plot.x} y={plot.y} width={plot.w} height={plot.h} fill="none" />
        <g className="highcharts-grid highcharts-yaxis-grid">{gridLines}</g>
        <g className="highcharts-axis highcharts-xaxis">
          {xTicks}
          {!inverted
            ? <path className="highcharts-axis-line" d={`M ${plot.x} ${plotBottom + 0.5} L ${plot.x + plot.w} ${plotBottom + 0.5}`} stroke={THEME.axisColor} strokeWidth="1" />
            : <path className="highcharts-axis-line" d={`M ${plot.x - 0.5} ${plot.y} L ${plot.x - 0.5} ${plotBottom}`} stroke={THEME.axisColor} strokeWidth="1" />}
        </g>
        <g className="highcharts-axis highcharts-yaxis">
          {model.yTitles.map((t, k) => (
            <text key={k} className="highcharts-axis-title" x={t.x} y={t.y} textAnchor={t.anchor}
              style={{ fontSize: 16, fill: 'rgb(39, 44, 45)', whiteSpace: 'nowrap' }}>{t.text}</text>
          ))}
        </g>
        {hover && !inverted && (
          <path className="highcharts-crosshair" d={`M ${Math.round(tooltip?.lineX ?? 0) + 0.5} ${plot.y} L ${Math.round(tooltip?.lineX ?? 0) + 0.5} ${plotBottom}`} stroke={THEME.tooltip.borderColor} strokeWidth="1" />
        )}
        <g className="highcharts-series-group">{seriesNodes}</g>
        {plotLineNodes}
        <g className="highcharts-hover">{hoverMarks}</g>
        {legendNode}
        <g className="highcharts-axis-labels highcharts-xaxis-labels">{xLabelNodes}</g>
        <g className="highcharts-axis-labels highcharts-yaxis-labels">{yLabelNodes}</g>
      </svg>
      {tooltip && <Tooltip html={tooltip.html} x={tooltip.x} chartWidth={model.width} />}
    </div>
  );
}

function Tooltip({ html, x, chartWidth }) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => { if (ref.current) setW(ref.current.offsetWidth); }, [html]);
  const left = Math.max(-40, Math.min(x - w / 2, chartWidth - w + 40));
  return (
    <div ref={ref} className="chart-tooltip" style={{ left, bottom: THEME.height + 12 }}
      dangerouslySetInnerHTML={{ __html: html }} />
  );
}
