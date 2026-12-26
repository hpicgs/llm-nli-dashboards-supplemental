// Dashboard Konjunktur – Außenhandel
// Original: https://www.dashboard-konjunktur.de/konjunktur/Aussenhandel
// Data: data/snapshot/konjunktur/dashboards/Aussenhandel.json (snapshot 2026-10-13)
// 6 indicator cards, in display order:
//    1. Außenhandel Gesamtentwicklung  [line, csv/39b2a7e1-ba25-4a63-bbc6-622428d443b0.csv]
//    2. Außenhandel nach VGR-Konzept  [line, csv/100c216e-5538-4312-a621-120fd51c88b5.csv]
//    3. Außenhandel mit ausgewählten Ländergruppen  [line, csv/8fa9de81-d04d-4eaa-b518-a32e7eacc8de.csv]
//    4. Außenhandel mit ausgewählten Ländern  [line, csv/c81e4693-ccc9-4146-a465-52c40ed7d6bf.csv]
//    5. Baltic Dry Index (Frachtratenindex der Baltic Exchange, London)  [line, csv/ec7acffd-a98c-4399-8518-3de3bf8446c6.csv]
//    6. ifo Exporterwartungen und RWI/ISL-Containerumschlag-Index  [line, csv/b19380d6-a64d-42c7-9f21-28d010985fc3.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Aussenhandel',
  name: "Außenhandel",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Aussenhandel',
};

export default function Aussenhandel(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
