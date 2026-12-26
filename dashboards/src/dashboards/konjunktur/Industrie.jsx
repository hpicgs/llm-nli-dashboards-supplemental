// Dashboard Konjunktur – Industrie
// Original: https://www.dashboard-konjunktur.de/konjunktur/Industrie
// Data: data/snapshot/konjunktur/dashboards/Industrie.json (snapshot 2026-10-13)
// 11 indicator cards, in display order:
//    1. Produktion im Verarbeitenden Gewerbe und Bergbau  [line, csv/0b1035ac-b40e-45c9-83e0-bb83b22982ea.csv]
//    2. Produktion in Branchen des Verarbeitenden Gewerbes  [line, csv/6eff3190-98ba-478b-8363-c2a41386726b.csv]
//    3. Umsatz im Verarbeitenden Gewerbe und Bergbau  [line, csv/7d7b7bbb-043b-4697-9a98-5d9e28ef5bb4.csv]
//    4. Umsatz in Branchen des Verarbeitenden Gewerbes  [line, csv/d5c23b44-bf4e-4b2c-8128-8088709eff4c.csv]
//    5. Auftragseingang im Verarbeitenden Gewerbe  [line, csv/648a39d5-1178-4d56-8bd3-b79311e7caaf.csv]
//    6. Auftragseingang in Branchen des Verarbeitenden Gewerbes  [line, csv/b1f8669b-e56d-4faf-8859-4c8bafedce8b.csv]
//    7. Auftragsbestand im Verarbeitenden Gewerbe  [line, csv/6d3b6243-eea0-42ce-94cc-87aa43b99cfb.csv]
//    8. Verarbeitendes Gewerbe: Schätzung des Umsatzaggregats (unbereinigt)  [column, csv/7730b55d-9fd6-425b-8a1d-9e92e461d273.csv]
//    9. Lkw-Maut-Fahrleistungsindex  [line, csv/ce8bae1f-48c6-40fc-a5ba-31a1cfad915a.csv]
//   10. HCOB Einkaufsmanagerindex  [line, csv/74c6751a-6715-41b9-965e-e3cad02c107e.csv]
//   11. Automobilindustrie  [line, csv/98b691ad-146d-44b2-9072-12ce78e1f3db.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Industrie',
  name: "Industrie",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Industrie',
};

export default function Industrie(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
