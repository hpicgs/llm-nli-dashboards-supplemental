import { useEffect, useState } from 'react';
import IndicatorCard from './IndicatorCard.jsx';
import { loadDashboard, loadIndex, SITES } from '../data.js';
import { ChevronRight } from './icons.jsx';

/** One dashboard page (breadcrumb, title, description, indicator cards) rendered from the snapshot. */
export default function DashboardPage({ site, slug, linkPrefix = '#/' }) {
  const [dash, setDash] = useState(null);
  const [index, setIndex] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setDash(null);
    Promise.all([loadDashboard(site, slug), loadIndex(site)])
      .then(([d, i]) => { if (alive) { setDash(d); setIndex(i); } })
      .catch((e) => alive && setError(String(e)));
    return () => { alive = false; };
  }, [site, slug]);

  useEffect(() => {
    if (dash) document.title = `${dash.name} - ${SITES[site].name}`;
  }, [dash, site]);

  if (error) return <main className="main"><p>Dashboard konnte nicht geladen werden: {error}</p></main>;
  if (!dash) return <main className="main"><p style={{ marginTop: 48 }}>Inhalt wird geladen…</p></main>;

  const home = index?.dashboards.find((d) => d.section === 'HOMEPAGE');
  const isHome = dash.section === 'HOMEPAGE';
  const detailUrl = (ind) => {
    const s = ind.crossLink?.slug || String(ind.crossLink?.href || '').split('/').pop();
    return s ? `${dash.url.replace(/\/$/, '')}/${s}` : dash.url;
  };

  return (
    <main className="main" data-site={site} data-dashboard={slug}>
      <div>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          {!isHome && (
            <>
              <a href={`${linkPrefix}${site}/${home?.slug || SITES[site].home}`}>Startseite</a>
              <ChevronRight />
              <a href={`${linkPrefix}${site}/${slug}`} aria-current="page">{dash.name}</a>
            </>
          )}
        </nav>
      </div>
      <div className={`page-section ${site}`}>
        <section>
          <div className="description">
            <h2>{dash.longTitle}</h2>
            <div className="text" dangerouslySetInnerHTML={{ __html: dash.description }} />
          </div>
          <div className="card-list">
            {dash.indicators.map((ind) => (
              <IndicatorCard key={ind.id + ind.orderIndex} site={site} indicator={ind} originalUrl={detailUrl(ind)} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
