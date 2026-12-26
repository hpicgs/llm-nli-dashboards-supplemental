import { SITES } from '@replica/data.js';

export default function Sidebar({ site, active, index }) {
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
