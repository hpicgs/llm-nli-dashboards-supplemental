// Dashboard Konjunktur – Preise
// Original: https://www.dashboard-konjunktur.de/konjunktur/Preise
// Data: data/snapshot/konjunktur/dashboards/Preise.json (snapshot 2026-10-13)
// 15 indicator cards, in display order:
//    1. Verbraucherpreisindex  [line, csv/80845dfc-3e75-493f-b904-8424a8fbb331.csv]
//    2. Preisindizes nach Wirtschaftsstufen  [line, csv/acf2e668-c939-431b-9668-a1190d94d4e6.csv]
//    3. Verbraucherpreisentwicklung Energie  [line, csv/64821649-2909-49b3-a603-aba63315c1d9.csv]
//    4. Einfuhr- und Erzeugerpreisindizes von Energie  [line, csv/23becc52-ef3d-4640-bca5-c5a55d7441b8.csv]
//    5. Verbraucherpreisindex für Nettokaltmiete, Wohnungsnebenkosten und Haushaltsenergie  [line, csv/2f9b4fa8-6602-425f-952e-2492a1282a9b.csv]
//    6. Preisindizes zu Bau oder Erwerb von Wohneigentum  [line, csv/0c5e1ced-3952-4a3c-9a7e-f3a87e1d9975.csv]
//    7. Preisindex für Eigentumswohnungen nach Kreistypen  [line, csv/277c4afc-0b14-41ee-a1de-42e67208dcc8.csv]
//    8. Preisindex für Ein- und Zweifamilienhäuser nach Kreistypen  [line, csv/9405967a-5789-42a6-aa51-e41d5cacbb21.csv]
//    9. Ölpreis (Sorte Brent)  [line, csv/53586a2f-cf7f-42c3-afd0-2578d61883bb.csv]
//   10. Kraftstoffpreise an öffentlichen Tankstellen  [line, csv/6dc5afe9-d771-4b85-bc18-bdef936ca2c8.csv]
//   11. Preisentwicklung für ausgewählte Baumaterialien  [line, csv/6fe21e9e-2d03-4c88-b021-fa27d7500ddd.csv]
//   12. Baupreisindizes  [line, csv/a1ff61a6-00ce-46c9-8285-831c5c85157a.csv]
//   13. Wechselkurs Euro/US-Dollar  [line, csv/8a9430f7-4230-47b7-9c3b-b367d73f93d1.csv]
//   14. Gold- und Kupferpreis  [line, csv/2b87c03b-dabd-4aa4-b6f3-8d15cf06d35a.csv]
//   15. Benzinpreise im EU-Vergleich  [bar, csv/257ba57a-f941-4129-83cc-066202338645.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Preise',
  name: "Preise",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Preise',
};

export default function Preise(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
