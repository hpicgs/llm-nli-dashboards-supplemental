// Chart theme of the original dashboards (Highcharts defaults + the site's own theme "se" from its JS bundle).
export const THEME = {
  colors: ['#3366CC', '#CC0033', '#339966', '#66CCFF', '#FF9900', '#333366', '#FF6600', '#66CC66', '#990033', '#2C6622', '#FFCC33', '#660022'],
  font: '"StatisSans", sans-serif',
  textColor: '#333333',
  height: 400,
  spacing: { top: 10, right: 20, bottom: 20, left: 0 },
  axisColor: '#333333',
  yGridWidth: 0.1,
  xTickLength: 10,
  labelFontSize: 13,
  labelDistance: 15, // distance between axis line and labels (both axes)
  legend: {
    padding: 8, itemMarginTop: 2, itemMarginBottom: 2, itemDistance: 20, margin: 12,
    symbolWidth: 24, symbolHeight: 14, symbolPadding: 5, fontSize: 14, lineHeight: 17,
    color: '#333333', hiddenColor: '#666666',
  },
  markerSymbols: ['circle', 'diamond', 'square', 'triangle', 'triangle-down'],
  markerRadius: 4,
  lineWidth: 2,
  areaFillOpacity: 0.75,
  column: { groupPadding: 0.2, pointPadding: 0.1, borderRadius: 3, borderColor: '#ffffff', borderWidth: 1 },
  tooltip: { borderColor: '#B0B5B7', borderRadius: 2 },
};

// Highcharts dashStyle → stroke-dasharray (multiplied by the stroke width)
export function dashArray(style, width) {
  if (!style) return undefined;
  const v = style.toLowerCase();
  if (v === 'solid' || v === 'none') return undefined;
  const arr = v
    .replace('shortdashdotdot', '3,1,1,1,1,1,')
    .replace('shortdashdot', '3,1,1,1')
    .replace('shortdot', '1,1,')
    .replace('shortdash', '3,1,')
    .replace('longdash', '8,3,')
    .replace(/dot/g, '1,3,')
    .replace('dash', '4,3,')
    .replace(/,$/, '')
    .split(',');
  return arr.map((n) => parseInt(n, 10) * width).join(',');
}
