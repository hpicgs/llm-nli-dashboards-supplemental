import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Chart from '../charts/Chart.jsx';
import { buildSeries, parseCsv } from '../charts/model.js';
import { loadCsv, csvUrl } from '../data.js';
import { InfoIcon, TrendArrow, MenuIcon, ArrowRight } from './icons.jsx';

function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    setW(Math.floor(ref.current.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function useOutsideClose(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open, setOpen]);
  return ref;
}

function Headline({ text, info }) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, setOpen);
  return (
    <div className="spacing">
      <section>
        <div className="headline">
          <div className="headline-title">
            <h3 className="headline-text">{text}</h3>
            {info && (
              <div className="info-wrap" ref={ref}>
                <button type="button" className="icon-button" aria-label="Weitere Informationen" onClick={() => setOpen(!open)}><InfoIcon /></button>
                {open && <div className="popover" role="dialog">{info}</div>}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Widgets({ widgets }) {
  const cells = [];
  widgets.forEach((w, i) => {
    const col = i % 2;
    if (col === 1) cells.push(<div key={`d${i}`} className="widget-divider"><div /></div>);
    cells.push(
      <div key={w.id || i} className="widget-item" style={{ gridColumn: widgets.length === 1 ? 1 : col === 0 ? 1 : 3 }}>
        <div className="widget-box">
          <div className="widget-value">
            {w.hasArrow && w.arrowDirection && <div className="arrow"><TrendArrow direction={w.arrowDirection} /></div>}
            <span className="value">{`${w.value}${w.unit ? ` ${w.unit}` : ''}`}</span>
          </div>
          <p className="widget-description">{w.text}</p>
        </div>
      </div>,
    );
  });
  return <div className={`widgets${widgets.length === 1 ? ' single' : ''}`}>{cells}</div>;
}

function ChartMenu({ site, chart, title }) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, setOpen);
  const downloadable = site === 'konjunktur' ? chart.csvDownloadButton === true && !!chart.csv : !!chart.csv;
  return (
    <div className="chart-menu" ref={ref}>
      <div className="chart-menu"><div><div className="label-button-wrap">
        <button type="button" className="label-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <MenuIcon /><span>Mehr</span>
        </button>
      </div></div></div>
      {open && (
        <div className="menu-dropdown" role="menu">
          {downloadable
            ? <a role="menuitem" href={csvUrl(site, chart.csv)} download={`${(title || 'daten').replace(/[^\wäöüÄÖÜß -]+/g, '').trim()}.csv`} onClick={() => setOpen(false)}>Daten herunterladen</a>
            : <button type="button" role="menuitem" disabled style={{ color: '#999', cursor: 'default' }}>Kein Datendownload verfügbar</button>}
        </div>
      )}
    </div>
  );
}

function ChartBlock({ site, indicator }) {
  const { chart } = indicator;
  const holder = useRef(null);
  const width = useWidth(holder);
  const [csv, setCsv] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    if (chart.csv) loadCsv(site, chart.csv).then((t) => alive && setCsv(t)).catch((e) => alive && setError(String(e)));
    return () => { alive = false; };
  }, [site, chart.csv]);
  const data = useMemo(() => (csv ? buildSeries(chart.config, parseCsv(csv, chart.config.data?.itemDelimiter || ';')) : null), [csv, chart.config]);
  // the original shows the chart title as plain text
  const titleText = (() => { const d = document.createElement('div'); d.innerHTML = chart.config.title?.text || ''; return d.textContent.trim(); })();
  return (
    <div className="spacing">
      <div className="chart-block">
        <div className="chart-head">
          <div className="chart-title">{titleText}</div>
          <ChartMenu site={site} chart={chart} title={indicator.headline} />
        </div>
        <div className="chart-container">
          <div className="chart-holder" ref={holder}>
            {error && <div className="chart-loading">Der Indikator konnte nicht geladen werden</div>}
            {!error && !data && <div className="chart-loading">Inhalt wird geladen…</div>}
            {data && width > 0 && <Chart config={chart.config} data={data} width={width} chartId={indicator.id} csvPath={chart.csv} />}
          </div>
          <div className="chart-footnotes" />
        </div>
      </div>
    </div>
  );
}

export default function IndicatorCard({ site, indicator, originalUrl }) {
  return (
    <article className="card" aria-label={indicator.headline} data-indicator-id={indicator.id}>
      {indicator.headline && <Headline text={indicator.headline} info={indicator.info} />}
      {indicator.widgets?.length > 0 && <div><Widgets widgets={indicator.widgets} /></div>}
      {indicator.chart && <ChartBlock site={site} indicator={indicator} />}
      {indicator.crossLink && (
        <div>
          <a className="cross-link" href={originalUrl} target="_blank" rel="noreferrer">
            {indicator.crossLink.label || 'Zur Detailansicht'}<ArrowRight />
          </a>
        </div>
      )}
    </article>
  );
}
