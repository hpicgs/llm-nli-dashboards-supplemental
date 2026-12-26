// Dashboard Konjunktur – Energie
// Original: https://www.dashboard-konjunktur.de/konjunktur/Energie
// Data: data/snapshot/konjunktur/dashboards/Energie.json (snapshot 2026-10-13)
// 9 indicator cards, in display order:
//    1. Nettostromerzeugung  [area, csv/868441d7-cbbd-42c3-86cb-3ca038009ba1.csv]
//    2. Strompreis  [line, csv/b22b1890-7295-49b7-8fea-ca9cc1adb7fc.csv]
//    3. Verbraucherpreisentwicklung Energie  [line, csv/64821649-2909-49b3-a603-aba63315c1d9.csv]
//    4. Einfuhr- und Erzeugerpreisindizes von Energie  [line, csv/23becc52-ef3d-4640-bca5-c5a55d7441b8.csv]
//    5. Exporte und Importe von Wasserstoff  [line, csv/4dd74d98-68be-4992-affa-a4f3b3a2a348.csv]
//    6. Gasimporte nach Deutschland  [area, csv/cd885fe1-f7fc-4e88-bb7c-848e781718cb.csv]
//    7. Füllstand deutscher Erdgasspeicher  [line, csv/1e94a17e-9b51-483b-88ca-2332fce01e7c.csv]
//    8. Ölpreis (Sorte Brent)  [line, csv/53586a2f-cf7f-42c3-afd0-2578d61883bb.csv]
//    9. Nettonennleistung der Anlagen zur Elektrizitätserzeugung  [line, csv/fe11aec5-c62a-4b95-b229-6631c6c31c89.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Energie',
  name: "Energie",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Energie',
};

export default function Energie(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
