import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createDashboard } from './model.js';
import Sidebar from './Sidebar.jsx';
import DashboardPage from './DashboardPage.jsx';
import '@replica/styles.css';

function App() {
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let request;
    async function navigate() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      setPage(null);
      setError('');
      window.scrollTo(0, 0);
      try {
        const parts = location.hash.slice(1).split('/').filter(Boolean).map(decodeURIComponent);
        const standalone = parts[0] === 'standalone';
        if (standalone) parts.shift();
        const [site = 'konjunktur', slug = ''] = parts;
        const response = await fetch('/api/dashboard?' + new URLSearchParams({ site, slug }), { signal });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if (!signal.aborted) setPage({ ...createDashboard(result), standalone });
      } catch (e) {
        if (!signal.aborted) setError(e.message);
      }
    }
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => {
      request.abort();
      window.removeEventListener('hashchange', navigate);
    };
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!page) return <p>Inhalt wird geladen…</p>;
  const { site, slug } = page.dashboard;
  const content = <DashboardPage key={page.revision + site + slug} page={page} />;
  if (page.standalone) return <div className="standalone">{content}</div>;
  return (
    <div className="layout">
      <Sidebar site={site} active={slug} index={page.index} />
      <div className="layout-content">{content}</div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
