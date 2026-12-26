// Axis extremes and tick positions, following Highcharts 11 (the library behind the original dashboards):
// tickPixelInterval 72 (y) / 100 (x), startOnTick/endOnTick on value axes, soft threshold at 0,
// normalizeTickInterval with the multiples 1, 2, 2.5, 5, 10 and the getTimeTicks unit table for datetime axes.

const MS = { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 24192e5, year: 314496e5 };
const UNITS = [
  ['second', [1, 2, 5, 10, 15, 30]],
  ['minute', [1, 2, 5, 10, 15, 30]],
  ['hour', [1, 2, 3, 4, 6, 8, 12]],
  ['day', [1, 2]],
  ['week', [1, 2]],
  ['month', [1, 2, 3, 4, 6]],
  ['year', null],
];

export const correctFloat = (n, prec = 14) => parseFloat(n.toPrecision(prec));
export const getMagnitude = (n) => Math.pow(10, Math.floor(Math.log(n) / Math.LN10));

export function normalizeTickInterval(interval, multiples, magnitude, allowDecimals, hasTickAmount = false) {
  magnitude = magnitude ?? getMagnitude(interval);
  const normalized = interval / magnitude;
  if (!multiples) {
    multiples = hasTickAmount ? [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] : [1, 2, 2.5, 5, 10];
    if (allowDecimals === false) {
      if (magnitude === 1) multiples = multiples.filter((m) => m % 1 === 0);
      else if (magnitude <= 0.1) multiples = [1 / magnitude];
    }
  }
  let ret = interval;
  for (let i = 0; i < multiples.length; i++) {
    ret = multiples[i];
    if ((hasTickAmount && ret * magnitude >= interval) ||
      (!hasTickAmount && normalized <= (multiples[i] + (multiples[i + 1] || multiples[i])) / 2)) break;
  }
  return correctFloat(ret * magnitude, -Math.round(Math.log(0.001) / Math.LN10));
}

/**
 * Value axis (y, or x of a linear axis).
 * dataMin/dataMax: extremes of the visible data; len: axis length in px.
 * threshold/softThreshold: 0 / true for line series, 0 / false for column, bar and area series.
 */
export function linearAxis({ dataMin, dataMax, len, min: userMin, max: userMax, tickInterval: userTi,
  isX = false, threshold = null, softThreshold = true, allowDecimals = false, startOnTick = !isX, endOnTick = !isX,
  minPadding = isX ? 0 : 0.05, maxPadding = isX ? 0 : 0.05, tickAmount = null }) {
  const tickPixelInterval = isX ? 100 : 72;
  const hasData = isFinite(dataMin) && isFinite(dataMax);
  let min = userMin ?? (hasData ? dataMin : 0);
  let max = userMax ?? (hasData ? dataMax : 1);
  // hard threshold (column, bar, area): the axis starts at the threshold and is not padded on that side
  if (threshold !== null && !softThreshold && hasData) {
    if (dataMin >= threshold) { if (userMin == null) min = threshold; minPadding = 0; }
    else if (dataMax <= threshold) { if (userMax == null) max = threshold; maxPadding = 0; }
  }
  if (min === max) {
    // Highcharts: single value → the axis spans around it
    if (userMax == null) max = min + 1; else min = max - 1;
  }
  const range = max - min;
  if (userMin == null && minPadding && hasData) min -= range * minPadding;
  if (userMax == null && maxPadding && hasData) max += range * maxPadding;
  // soft threshold (line series): only snap to the threshold when padding crossed it
  if (threshold !== null && softThreshold && hasData) {
    if (userMin == null && min < threshold && dataMin >= threshold) min = threshold;
    else if (userMax == null && max > threshold && dataMax <= threshold) max = threshold;
  }
  let ti = userTi != null && isFinite(+userTi) && +userTi > 0 ? +userTi : null;
  // Highcharts Axis.setTickAmount: aligned axes (alignTicks) get ceil(len / tickPixelInterval) + 1 ticks
  let finalTickAmt = null;
  if (tickAmount && tickAmount < 4) { finalTickAmt = tickAmount; tickAmount = 5; }
  if (!ti) {
    const raw = tickAmount ? (max - min) / Math.max(tickAmount - 1, 1)
      : (max - min) * tickPixelInterval / Math.max(len, tickPixelInterval);
    ti = normalizeTickInterval(raw, null, getMagnitude(raw), allowDecimals, !!tickAmount);
  }
  // startOnTick / endOnTick also round explicit min/max out to the next tick (Highcharts docs: "might be rounded")
  let ticks = linearTicks(min, max, ti);
  if (startOnTick) min = ticks[0];
  if (endOnTick) max = ticks[ticks.length - 1];
  if (tickAmount) {
    // Axis.adjustTickAmount
    for (let guard = 0; guard < 10 && ticks.length > tickAmount; guard++) {
      ti *= 2;
      ticks = linearTicks(min, max, ti);
      if (startOnTick) min = ticks[0];
      if (endOnTick) max = ticks[ticks.length - 1];
    }
    const thr = threshold !== null ? threshold : (softThreshold ? 0 : null);
    while (ticks.length < tickAmount) {
      if (ticks.length % 2 || min === thr) ticks.push(correctFloat(ticks[ticks.length - 1] + ti));
      else ticks.unshift(correctFloat(ticks[0] - ti));
    }
    min = startOnTick ? ticks[0] : Math.min(min, ticks[0]);
    max = endOnTick ? ticks[ticks.length - 1] : Math.max(max, ticks[ticks.length - 1]);
    if (finalTickAmt) {
      const n = ticks.length;
      ticks = ticks.filter((_, i) => !((finalTickAmt === 3 && i % 2 === 1) || (finalTickAmt <= 2 && i > 0 && i < n - 1)));
    }
    return { min, max, ticks, tickInterval: ti };
  }
  const eps = Math.abs(ti) * 1e-9;
  ticks = ticks.filter((t) => t >= min - eps && t <= max + eps);
  return { min, max, ticks, tickInterval: ti };
}

function linearTicks(min, max, ti) {
  const roundedMin = correctFloat(Math.floor(min / ti) * ti);
  const roundedMax = correctFloat(Math.ceil(max / ti) * ti);
  const ticks = [];
  let pos = roundedMin;
  for (let i = 1; pos <= roundedMax + ti * 1e-9 && i < 2000; i++) {
    ticks.push(pos);
    pos = correctFloat(roundedMin + i * ti);
  }
  return ticks;
}

/** Datetime x axis. Ticks are aligned in Europe/Berlin time like the original (time.useUTC: false). */
export function datetimeAxis({ min, max, len, minTickInterval = 0, tzOffset, minPointOffset = 0 }) {
  const raw = Math.max((max - min) * 100 / Math.max(len, 100), minTickInterval || 0);
  const { unitRange, count, unitName } = normalizeTimeTickInterval(raw);
  // ticks start at the unit boundary before min; Highcharts trims those below min - minPointOffset
  const ticks = timeTicks(min, max, unitName, count, tzOffset, minPointOffset);
  return { min, max, ticks, unitName, count, tickInterval: unitRange * count };
}

export function normalizeTimeTickInterval(tickInterval) {
  let unit = UNITS[UNITS.length - 1];
  let interval = MS[unit[0]];
  let multiples = unit[1];
  for (let i = 0; i < UNITS.length; i++) {
    unit = UNITS[i];
    interval = MS[unit[0]];
    multiples = unit[1];
    if (UNITS[i + 1]) {
      const lessThan = (interval * multiples[multiples.length - 1] + MS[UNITS[i + 1][0]]) / 2;
      if (tickInterval <= lessThan) break;
    }
  }
  if (interval === MS.year && tickInterval < 5 * interval) multiples = [1, 2, 5];
  const count = normalizeTickInterval(tickInterval / interval, multiples,
    unit[0] === 'year' ? Math.max(getMagnitude(tickInterval / interval), 1) : 1);
  return { unitRange: interval, count, unitName: unit[0] };
}

// local (Berlin) calendar helpers; tzOffset(ts) returns the UTC offset in ms at ts
const localUTC = (y, m, d, tzOffset) => {
  const guess = Date.UTC(y, m, d);
  return guess - tzOffset(guess - tzOffset(guess));
};

function timeTicks(min, max, unit, count, tzOffset, mpo = 0) {
  const ticks = [];
  const tz = tzOffset || (() => 0);
  const L = new Date(min + tz(min));
  if (unit === 'year') {
    let y = L.getUTCFullYear();
    y -= ((y % count) + count) % count;
    for (let t = localUTC(y, 0, 1, tz); t <= max + mpo; y += count, t = localUTC(y, 0, 1, tz)) if (t >= min - mpo) ticks.push(t);
  } else if (unit === 'month') {
    const y = L.getUTCFullYear();
    let m = L.getUTCMonth();
    m -= m % count;
    for (let t = localUTC(y, m, 1, tz); t <= max + mpo; m += count, t = localUTC(y, m, 1, tz)) if (t >= min - mpo) ticks.push(t);
  } else if (unit === 'week' || unit === 'day') {
    let d = L.getUTCDate();
    const y = L.getUTCFullYear(), m = L.getUTCMonth();
    if (unit === 'week') d -= (L.getUTCDay() + 6) % 7; // weeks start on Monday
    const stepDays = unit === 'week' ? 7 * count : count;
    for (let t = localUTC(y, m, d, tz); t <= max + mpo; d += stepDays, t = localUTC(y, m, d, tz)) if (t >= min - mpo) ticks.push(t);
  } else {
    const step = MS[unit] * count;
    for (let t = Math.floor(min / step) * step; t <= max + mpo; t += step) if (t >= min - mpo) ticks.push(t);
  }
  return ticks;
}

export { MS };
