// Text measurement with the page font. Uses an SVG <text> element and getBBox(), the same way Highcharts
// measures labels, so margins and legend widths come out like on the original pages.
let svg = null, textEl = null;
const cache = new Map();

function ensure() {
  if (textEl) return;
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;left:-9999px;top:-9999px;visibility:hidden';
  textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  svg.appendChild(textEl);
  document.body.appendChild(svg);
}

export function textWidth(text, fontSize = 13, weight = 400) {
  const key = `${fontSize}|${weight}|${text}`;
  if (cache.has(key)) return cache.get(key);
  ensure();
  textEl.setAttribute('style', `font-family: StatisSans, sans-serif; font-size: ${fontSize}px; font-weight: ${weight}; white-space: pre`);
  textEl.textContent = String(text);
  const w = textEl.getBBox().width;
  cache.set(key, w);
  return w;
}

/** Word-wrap like Highcharts SVG text wrapping (break on spaces; long words stay whole). */
export function wrapText(text, maxWidth, fontSize) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (line && textWidth(candidate, fontSize) > maxWidth) {
      lines.push(line);
      line = w;
    } else line = candidate;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

export function clearMeasureCache() {
  cache.clear();
}
