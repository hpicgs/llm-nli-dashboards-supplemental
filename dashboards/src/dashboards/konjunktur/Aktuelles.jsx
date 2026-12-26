// Dashboard Konjunktur – Aktuelles im Überblick
// Original: https://www.dashboard-konjunktur.de/konjunktur
// Data: data/snapshot/konjunktur/dashboards/Aktuelles.json (snapshot 2026-10-13)
// 12 indicator cards, in display order:
//    1. Ölpreis (Sorte Brent)  [line, csv/53586a2f-cf7f-42c3-afd0-2578d61883bb.csv]
//    2. Kraftstoffpreise an öffentlichen Tankstellen  [line, csv/6dc5afe9-d771-4b85-bc18-bdef936ca2c8.csv]
//    3. Benzinpreise im EU-Vergleich  [bar, csv/257ba57a-f941-4129-83cc-066202338645.csv]
//    4. Pegelstände am Rhein  [line, csv/14dd5660-09e0-4da0-b13b-6931b2236117.csv]
//    5. Verbraucherpreisindex  [line, csv/80845dfc-3e75-493f-b904-8424a8fbb331.csv]
//    6. Verbraucherpreisentwicklung Energie  [line, csv/64821649-2909-49b3-a603-aba63315c1d9.csv]
//    7. Einfuhr- und Erzeugerpreisindizes von Energie  [line, csv/23becc52-ef3d-4640-bca5-c5a55d7441b8.csv]
//    8. Füllstand deutscher Erdgasspeicher  [line, csv/1e94a17e-9b51-483b-88ca-2332fce01e7c.csv]
//    9. Gasimporte nach Deutschland  [area, csv/cd885fe1-f7fc-4e88-bb7c-848e781718cb.csv]
//   10. Entwicklung der Bruttowertschöpfung nach Wirtschaftsbereichen  [line, csv/8e93894b-4503-450a-9e9b-3d840f3a7ff0.csv]
//   11. Produktion im Verarbeitenden Gewerbe und Bergbau  [line, csv/0b1035ac-b40e-45c9-83e0-bb83b22982ea.csv]
//   12. Außenhandel Gesamtentwicklung  [line, csv/39b2a7e1-ba25-4a63-bbc6-622428d443b0.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Aktuelles',
  name: "Aktuelles im Überblick",
  original: 'https://www.dashboard-konjunktur.de/konjunktur',
};

export default function Aktuelles(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
