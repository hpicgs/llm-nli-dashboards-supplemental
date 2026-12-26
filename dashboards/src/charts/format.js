// Number and date formatting as configured on the original sites
// (Highcharts lang: German, decimalPoint ",", thousandsSep ".", no numeric symbols, time.useUTC false → Europe/Berlin).

export const LANG = {
  decimalPoint: ',',
  thousandsSep: '.',
  months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  shortMonths: ['Jan.', 'Febr.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
  weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  shortWeekdays: ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'],
};

export const TIMEZONE = 'Europe/Berlin';

/** Highcharts.numberFormat(number, decimals, decimalPoint, thousandsSep) */
export function numberFormat(number, decimals = -1, decimalPoint = LANG.decimalPoint, thousandsSep = LANG.thousandsSep) {
  number = +number || 0;
  decimals = +decimals;
  const origDec = (number.toString().split('.')[1] || '').split('e')[0].length;
  const exponent = number.toString().split('e');
  let firstDecimals = decimals;
  if (decimals === -1) decimals = Math.min(origDec, 20);
  else if (!isFinite(decimals)) decimals = 2;
  else if (decimals && exponent[1] && +exponent[1] < 0) {
    firstDecimals = decimals + +exponent[1];
    if (firstDecimals >= 0) {
      exponent[0] = (+exponent[0]).toExponential(firstDecimals).split('e')[0];
      decimals = firstDecimals;
    } else { exponent[0] = exponent[0].split('.')[0] || 0; number = decimals < 20 ? +(exponent[0] * Math.pow(10, exponent[1])).toFixed(decimals) : 0; exponent[1] = 0; }
  }
  const roundedNumber = (Math.abs(exponent[1] ? +exponent[0] : number) + Math.pow(10, -Math.max(decimals, origDec) - 1)).toFixed(decimals);
  const strinteger = String(parseInt(roundedNumber, 10));
  const thousands = strinteger.length > 3 ? strinteger.length % 3 : 0;
  let ret = number < 0 ? '-' : '';
  ret += thousands ? strinteger.substr(0, thousands) + thousandsSep : '';
  if (+exponent[1] < 0 && !firstDecimals) ret = '0';
  else ret += strinteger.substr(thousands).replace(/(\d{3})(?=\d)/g, '$1' + thousandsSep);
  if (decimals) ret += decimalPoint + roundedNumber.slice(-decimals);
  if (exponent[1] && +ret !== 0) ret += 'e' + exponent[1];
  return ret;
}

/** Default axis label (Axis.defaultLabelFormatter without numericSymbols): separator only from 10.000 on. */
export function defaultAxisLabel(value) {
  return Math.abs(value) >= 10000 ? numberFormat(value, -1) : numberFormat(value, -1, undefined, '');
}

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TIMEZONE, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  second: 'numeric', weekday: 'short', hourCycle: 'h23',
});
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function localParts(ts) {
  const p = {};
  for (const { type, value } of partsFmt.formatToParts(new Date(ts))) p[type] = value;
  return { year: +p.year, month: +p.month - 1, day: +p.day, hour: +p.hour % 24, minute: +p.minute, second: +p.second, weekday: WD[p.weekday] };
}

const pad = (n, len = 2, ch = '0') => String(n).padStart(len, ch);

/** Highcharts.dateFormat subset (%a %A %d %e %w %b %B %m %o %y %Y %H %k %M %S %L) in Europe/Berlin time. */
export function dateFormat(format, ts) {
  const d = localParts(ts);
  const map = {
    a: LANG.shortWeekdays[d.weekday], A: LANG.weekdays[d.weekday], d: pad(d.day), e: pad(d.day, 2, ' '), w: d.weekday,
    b: LANG.shortMonths[d.month], B: LANG.months[d.month], m: pad(d.month + 1), o: d.month + 1,
    y: String(d.year).substr(2, 2), Y: d.year, H: pad(d.hour), k: d.hour, M: pad(d.minute), S: pad(d.second),
    L: pad(Math.floor(ts % 1000), 3),
  };
  return format.replace(/%([a-zA-Z])/g, (m, k) => (k in map ? map[k] : m));
}

/** Highcharts format strings like "{value:%Y}", "{value:,.1f}", "{value}". */
export function formatTemplate(template, ctx) {
  return template.replace(/\{([^}:]+)(?::([^}]*))?\}/g, (m, key, fmt) => {
    const val = key.split('.').reduce((o, k) => (o == null ? o : o[k]), ctx);
    if (val == null) return '';
    if (fmt) {
      if (fmt.includes('%')) return dateFormat(fmt, val);
      const dec = /\.(\d)/.exec(fmt);
      return numberFormat(val, dec ? +dec[1] : -1, LANG.decimalPoint, fmt.includes(',') ? LANG.thousandsSep : '');
    }
    return typeof val === 'number' ? numberFormat(val, -1) : String(val);
  });
}

/** Evaluate a function string stored in the chart config, as the original site does (evalHighchartFunctions). */
const fnCache = new Map();
export function compileFn(src) {
  if (typeof src !== 'string' || !src.trim().startsWith('function')) return null;
  if (fnCache.has(src)) return fnCache.get(src);
  let fn = null;
  try {
    // eslint-disable-next-line no-new-func
    fn = Function(`return (${src});`)();
  } catch (e) {
    console.warn('Could not compile config function', e);
  }
  fnCache.set(src, fn);
  return fn;
}

export function callFn(src, thisArg, fallback = '') {
  const fn = compileFn(src);
  if (!fn) return fallback;
  try {
    const r = fn.call(thisArg);
    return r == null ? fallback : r;
  } catch (e) {
    return fallback;
  }
}
