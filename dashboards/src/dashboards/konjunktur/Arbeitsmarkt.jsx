// Dashboard Konjunktur – Arbeitsmarkt
// Original: https://www.dashboard-konjunktur.de/konjunktur/Arbeitsmarkt
// Data: data/snapshot/konjunktur/dashboards/Arbeitsmarkt.json (snapshot 2026-10-13)
// 8 indicator cards, in display order:
//    1. Arbeitslosigkeit und offene Stellen  [line, csv/67540e87-5eb4-4ecb-944b-e5b97daec7be.csv]
//    2. Erwerbstätigkeit  [line, csv/cf4fab75-4a09-416a-a88f-b9048830c646.csv]
//    3. Entwicklung der Nominallöhne nach Quintilen  [column, csv/94f7b65f-53a0-49af-bc57-c357f8cf7283.csv]
//    4. Entwicklung der Nominallöhne nach Beschäftigungsart  [line, csv/e50ebf7a-4c5e-45fd-8749-7d2ac44ca10e.csv]
//    5. Erwerbslosenquoten der EU-Staaten  [line, csv/75b86d65-e789-484e-a3ad-a6d98d36f151.csv]
//    6. Stimmungsindikatoren Arbeitsmarkt  [line, csv/93bb6d5f-8af2-45b1-aea5-6a6617176d1b.csv]
//    7. Entwicklung des deutschen Arbeitsmarktes anhand der LinkedIn Hiring Rate  [line, csv/7ec384cf-2757-46b7-aa99-187b305b546c.csv]
//    8. Entwicklung des deutschen Arbeitsmarktes anhand von Stellenausschreibungen auf Indeed  [line, csv/a496b3dc-0c63-4d43-8a40-fcabeec2c86f.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Arbeitsmarkt',
  name: "Arbeitsmarkt",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Arbeitsmarkt',
};

export default function Arbeitsmarkt(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
