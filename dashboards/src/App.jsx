import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import { findDashboard } from './dashboards/index.js';
import { SITES } from './data.js';

// Hash routes
//   #/<site>/<slug>              dashboard with sidebar navigation
//   #/standalone/<site>/<slug>   the same dashboard as a single page without sidebar
function parseHash() {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const standalone = parts[0] === 'standalone';
  if (standalone) parts.shift();
  const site = SITES[parts[0]] ? parts[0] : 'konjunktur';
  const slug = parts[1] || SITES[site].home;
  return { standalone, site, slug };
}

export default function App() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const h = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const dash = findDashboard(route.site, route.slug);
  const page = dash ? <dash.Component key={`${dash.site}/${dash.slug}`} linkPrefix={route.standalone ? '#/standalone/' : '#/'} />
    : <main className="main"><p style={{ marginTop: 48 }}>Unbekanntes Dashboard: {route.site}/{route.slug}</p></main>;
  if (route.standalone) return <div className="standalone">{page}</div>;
  return (
    <div className="layout">
      <Sidebar site={route.site} active={dash?.slug} />
      <div className="layout-content">{page}</div>
    </div>
  );
}
