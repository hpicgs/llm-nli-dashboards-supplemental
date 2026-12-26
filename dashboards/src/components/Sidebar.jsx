import { useEffect, useState } from 'react';
import { loadIndex, SITES } from '../data.js';

/** Sidebar with the dashboards of the site. */
export default function Sidebar({ site, active }) {
  const [index, setIndex] = useState(null);
  useEffect(() => { loadIndex(site).then(setIndex); }, [site]);
  return (
    <aside className="sidebar-col">
    <nav className="sidebar" aria-label="Hauptnavigation">
      <div className="sidebar-top">
        <span className="site-name">{SITES[site].name}</span>
      </div>
      <ul>
        {(index?.dashboards || []).map((d) => (
          <li key={d.slug} className={d.slug === active ? 'active' : ''}>
            <a className="nav-link" href={`#/${site}/${d.slug}`} aria-current={d.slug === active ? 'page' : undefined}>
              <span>{d.name}</span>
            </a>
            <hr />
          </li>
        ))}
      </ul>
    </nav>
    </aside>
  );
}
