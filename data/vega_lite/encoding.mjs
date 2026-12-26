const TIMEUNIT = { day: 'utcyearmonthdate', week: 'utcyearmonthdate', month: 'utcyearmonth', quarter: 'utcyearquarter', year: 'utcyear' };
function frequency(ts) { // native frequency is not in the Highcharts config: inferred from the spacing of the x values
  const gaps = ts.slice(1).map((t, i) => (t - ts[i]) / 864e5).sort((a, b) => a - b), g = gaps[Math.floor(gaps.length / 2)];
  return g <= 1.5 ? 'day' : g <= 8 ? 'week' : g <= 35 ? 'month' : g <= 100 ? 'quarter' : 'year'; // > 1 year (every few years) = yearly with gaps
}
const MARK = { line: 'line', column: 'bar', bar: 'bar', area: 'area' };
const STACK = { normal: 'zero', percent: 'normalize' };
export const strip = html => String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const escaped = name => name.replace(/[.[\]\\]/g, c => '\\' + c); // a field name with these characters is a path in Vega unless escaped

// The parts of a chart that both outputs share. `series` are the plotted series in legend order; `x` and `value`
// name the fields of the key and of the plotted value.
export function describe(c, series, x, value, rows, perChart) {
  const temporal = c.xType === 'datetime';
  const freq = temporal ? frequency(rows.map(r => +r[0])) : null;
  const key = temporal ? { field: x, type: 'temporal', timeUnit: TIMEUNIT[freq] } : { field: x, type: 'nominal', sort: null };
  // display scaling lives in formatter options of the tooltip (e.g. value / 1e6 shown as 'Mrd. Euro')
  const tt = c.config.tooltip ?? {}, pow = +(tt.mathPow ?? 1) || 1, divide = tt.mathOperation === 'MATH_DIVIDER';
  const scaled = v => pow === 1 ? v : divide ? v / pow : v * pow;
  const suffix = (tt.valueSuffix || '').trim() || null;
  // one group per series type and y-axis: a chart with two y-axes has one layer per axis, also when both hold lines
  const groups = [];
  for (const s of series) {
    let g = groups.find(g => g.type === s.type && g.yAxis === s.yAxis);
    if (!g) groups.push(g = { type: s.type, yAxis: s.yAxis, names: [] });
    g.names.push(s.name.trim());
  }
  const twoAxes = new Set(series.map(s => s.yAxis)).size > 1;
  const unit = g => {
    const horizontal = g.type === 'bar', po = c.config.plotOptions?.[g.type] ?? {}, axis = c.config.yAxis?.[g.yAxis] ?? {};
    const stack = g.type === 'line' ? undefined : (STACK[po.stacking] ?? null);
    const y = { field: value, type: 'quantitative', ...(stack !== undefined ? { stack } : {}) };
    const title = strip(axis.title?.text) || (twoAxes ? g.names.join(', ') : suffix);
    if (perChart && title) y.title = title;
    const domain = {};
    if (perChart && axis.min != null) domain.domainMin = scaled(axis.min);
    if (perChart && axis.max != null) domain.domainMax = scaled(axis.max);
    if (Object.keys(domain).length) y.scale = domain;
    const enc = { [horizontal ? 'y' : 'x']: key, [horizontal ? 'x' : 'y']: y, color: { field: 'series', type: 'nominal', sort: null } };
    if (MARK[g.type] === 'bar' && stack === null && g.names.length > 1) enc[horizontal ? 'yOffset' : 'xOffset'] = { field: 'series', type: 'nominal', sort: null }; // grouped columns
    return { mark: MARK[g.type], encoding: enc };
  };
  const view = {};
  if (groups.length === 1) Object.assign(view, unit(groups[0]));
  else {
    view.layer = groups.map(g => ({ transform: [{ filter: { field: 'series', oneOf: g.names } }], ...unit(g) }));
    if (twoAxes) view.resolve = { scale: { y: 'independent' } };
  }
  return { view, rows, temporal, freq, tt, pow, divide, suffix };
}
