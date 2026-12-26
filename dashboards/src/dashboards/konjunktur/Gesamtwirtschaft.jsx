// Dashboard Konjunktur – Gesamtwirtschaft
// Original: https://www.dashboard-konjunktur.de/konjunktur/Gesamtwirtschaft
// Data: data/snapshot/konjunktur/dashboards/Gesamtwirtschaft.json (snapshot 2026-10-13)
// 12 indicator cards, in display order:
//    1. Entwicklung des Bruttoinlandsprodukts  [line, csv/a75ef72c-7546-4306-982e-e87954bf536c.csv]
//    2. Entwicklung ausgewählter Aggregate des BIP  [line, csv/2b446741-b38f-47e8-a43c-d4c3c4adb37c.csv]
//    3. Außenhandel nach VGR-Konzept  [line, csv/100c216e-5538-4312-a621-120fd51c88b5.csv]
//    4. Entwicklung der Bruttowertschöpfung nach Wirtschaftsbereichen  [line, csv/8e93894b-4503-450a-9e9b-3d840f3a7ff0.csv]
//    5. Produktionsindex für die Gesamtwirtschaft  [line, csv/d792c45d-fe5d-407f-811f-c641491698d6.csv]
//    6. Frühindikator zur Umsatzentwicklung der gewerblichen Wirtschaft aus Umsatzsteuervoranmeldungen  [line, csv/2d913df4-456d-4aad-8bdd-79c4d56a8984.csv]
//    7. EU-Konjunkturumfrage: Indikator der wirtschaftlichen Einschätzung  [line, csv/d444102c-8e15-4eb8-9390-6bb157c53cbb.csv]
//    8. ifo Geschäftsklima  [line, csv/a2ee5098-c5f9-4b64-8e61-6a33eb81053d.csv]
//    9. DIW Konjunkturbarometer  [line, csv/e12d25ee-0ef8-4c76-b862-c81942946981.csv]
//   10. ZEW Konjunkturausblick  [line, csv/9e1ddca3-0352-4e41-b8e0-79f0469a542c.csv]
//   11. Stimmungsindikatoren Konsum  [line, csv/94e7942d-1730-4b53-adb3-bc2226f67918.csv]
//   12. Wöchentlicher Aktivitätsindex  [line, csv/6a57bdf2-b89b-457e-889d-e9787880fe7e.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Gesamtwirtschaft',
  name: "Gesamtwirtschaft",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Gesamtwirtschaft',
};

export default function Gesamtwirtschaft(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
