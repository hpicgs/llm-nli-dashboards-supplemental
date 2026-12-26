// Registry of all replicated dashboards: one file per dashboard in ./konjunktur.
const modules = import.meta.glob('./*/*.jsx', { eager: true });

export const DASHBOARDS = Object.values(modules).map((m) => ({ ...m.meta, Component: m.default }));

export function findDashboard(site, slug) {
  return DASHBOARDS.find((d) => d.site === site && d.slug.toLowerCase() === String(slug).toLowerCase());
}
