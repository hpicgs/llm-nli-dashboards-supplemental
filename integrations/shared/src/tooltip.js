import { callFn, numberFormat, dateFormat } from '@replica/charts/format.js';

function defaultTooltip(ctx, model) {
  const head = model.isCategory ? ctx.x : dateFormat('%e. %B %Y', ctx.x);
  const rows = (ctx.points || [ctx]).map((p) => `<div><span style="display:inline-block;width:10px;height:5px;vertical-align:middle;background-color:${p.color};margin-right:4px"></span><b>${numberFormat(p.y, -1)}</b> ${p.series.name}</div>`);
  return `<span style="display:inline-block;width:100%;text-align:center"><b>${head}</b></span><br>${rows.join('')}`;
}

export function formatTooltip(config, model, x, hoverPoints) {
  const xVal = model.isCategory ? model.categories[x] : x;
  const mk = ({ s, p }) => ({
    x: xVal, y: p.y, color: s.color, key: xVal, percentage: p.pct,
    series: { name: s.name, color: s.color, type: s.type, userOptions: s.userOptions, options: s.userOptions, index: s.index },
    point: { x: xVal, y: p.y, color: s.color, index: p.index },
  });
  const shared = config.tooltip?.shared !== false;
  const ctx = shared ? { x: xVal, key: xVal, points: hoverPoints.map(mk), y: hoverPoints[0]?.p.y } : hoverPoints[0] ? mk(hoverPoints[0]) : null;
  return config.tooltip?.formatter ? callFn(config.tooltip.formatter, ctx, '') || defaultTooltip(ctx, model) : defaultTooltip(ctx, model);
}
