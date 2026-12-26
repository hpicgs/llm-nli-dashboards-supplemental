import { connect, integration } from '@connection';
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import IndicatorCard from './IndicatorCard.jsx';
import { SITES } from '@replica/data.js';
import { ChevronRight } from '@replica/components/icons.jsx';

import './chat/chat.css';

const Chat = lazy(() => import('./chat/Chat.jsx'));

export default function DashboardPage({ page }) {
  const { dashboard: dash, index, cards, standalone, revision } = page;
  const { site, slug } = dash;
  const linkPrefix = standalone ? '#/standalone/' : '#/';
  useEffect(() => { document.title = dash.name + ' - ' + SITES[site].name; }, [dash, site]);

  const [active, setActive] = useState(null);
  const [open, setOpen] = useState(false);
  const launcher = useRef(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const connection = connect(page);
    setActive(connection);
    if (location.search === '?single') {
      window.__dashboardAnswer = async request => {
        delete window.__dashboardAnswer;
        const { answer } = await import('./chat/single.js');
        return answer(connection, page, request);
      };
    }
    return () => {
      delete window.__dashboardAnswer;
      queueMicrotask(connection.dispose);
    };
  }, [page]);

  const home = index?.dashboards.find((d) => d.section === 'HOMEPAGE');
  const isHome = dash.section === 'HOMEPAGE';
  const detailUrl = (ind) => {
    const s = ind.crossLink?.slug || String(ind.crossLink?.href || '').split('/').pop();
    return s ? `${dash.url.replace(/\/$/, '')}/${s}` : dash.url;
  };

  return (
    <main className="main" data-integration={integration} data-revision={revision} data-site={site} data-dashboard={slug}>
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
            {cards.map((card) => (
              <IndicatorCard key={card.indicator.id} site={site} card={card} csv={page.csv} originalUrl={detailUrl(card.indicator)} />
            ))}
          </div>
        </section>
      </div>
      <div className="vc-chat">
        <button className="vc-launch" hidden={open} ref={launcher} aria-label="Dashboard-Chat öffnen"
          onClick={() => { setOpen(true); setStarted(true); }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4v-4a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2ZM7 9h10M7 13h6" />
          </svg>Chat
        </button>
        {started && active && <Suspense fallback={<div className="vc-launch">Chat lädt …</div>}>
          <Chat connection={active} page={page} open={open} close={() => {
            setOpen(false);
            requestAnimationFrame(() => launcher.current?.focus());
          }} />
        </Suspense>}
      </div>
    </main>
  );
}
