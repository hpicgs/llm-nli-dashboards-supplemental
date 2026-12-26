// Dashboard Konjunktur – Dienstleistungen
// Original: https://www.dashboard-konjunktur.de/konjunktur/Dienstleistungen
// Data: data/snapshot/konjunktur/dashboards/Dienstleistungen.json (snapshot 2026-10-13)
// 5 indicator cards, in display order:
//    1. Einzelhandelsumsatz  [line, csv/4d50d3f0-082e-42ae-859b-34a5105ca495.csv]
//    2. Umsatz im Gastgewerbe  [line, csv/538dd0ac-be83-4e9a-9dd5-798c2528914f.csv]
//    3. Dienstleistungsproduktion  [line, csv/f93255a9-3544-48e2-bcee-2ec8d5cbf764.csv]
//    4. Flugverkehr in Deutschland  [line, csv/8490684e-ee84-4511-a84b-74cc8dd440b4.csv]
//    5. Bonitätschecks von Wohnungssuchenden  [line, csv/329d3041-fe07-4828-b5ce-ce2cf264f15f.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Dienstleistungen',
  name: "Dienstleistungen",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Dienstleistungen',
};

export default function Dienstleistungen(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
