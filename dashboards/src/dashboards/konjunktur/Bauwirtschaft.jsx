// Dashboard Konjunktur – Bauwirtschaft
// Original: https://www.dashboard-konjunktur.de/konjunktur/Bauwirtschaft
// Data: data/snapshot/konjunktur/dashboards/Bauwirtschaft.json (snapshot 2026-10-13)
// 14 indicator cards, in display order:
//    1. Produktion im Baugewerbe  [line, csv/bc09e044-0f19-4b84-86c1-63239080164d.csv]
//    2. Umsatz im Ausbaugewerbe  [line, csv/111b0169-cb2b-49f6-b1bb-01f89a263fd3.csv]
//    3. Umsatz im Bauhauptgewerbe  [line, csv/a818f956-0572-4dd2-ae91-65776e26879b.csv]
//    4. Umsatz im Bauhauptgewerbe - Schnellschätzung  [line, csv/d9b9fef7-8ea2-41e0-90d5-76568ebf6482.csv]
//    5. Auftragseingang im Bauhauptgewerbe  [line, csv/d20d805f-ae24-4f15-876b-9c24c29a4d33.csv]
//    6. Beschäftigung im Baugewerbe  [line, csv/4ac8d654-c3fc-4a17-a79a-32afde359c58.csv]
//    7. Genehmigte neu zu errichtende Wohngebäude mit ein und zwei Wohnungen nach überwiegend verwendeter Heizenergie  [line, csv/a9650b14-d5f2-4bed-9df2-523ab4b5404c.csv]
//    8. Anzahl genehmigter Wohnungen im Neubau nach Gebäudeart  [line, csv/9bf483d5-8f53-402b-9f52-edf87f39263e.csv]
//    9. Preisentwicklung für ausgewählte Baumaterialien  [line, csv/6fe21e9e-2d03-4c88-b021-fa27d7500ddd.csv]
//   10. Baupreisindizes  [line, csv/a1ff61a6-00ce-46c9-8285-831c5c85157a.csv]
//   11. Preisindizes zu Bau oder Erwerb von Wohneigentum  [line, csv/0c5e1ced-3952-4a3c-9a7e-f3a87e1d9975.csv]
//   12. Preisindex für Eigentumswohnungen nach Kreistypen  [line, csv/277c4afc-0b14-41ee-a1de-42e67208dcc8.csv]
//   13. Preisindex für Ein- und Zweifamilienhäuser nach Kreistypen  [line, csv/9405967a-5789-42a6-aa51-e41d5cacbb21.csv]
//   14. Neue Hypothekenverträge  [line, csv/8003c9b6-1289-4519-b4e3-3acf9e88df37.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Bauwirtschaft',
  name: "Bauwirtschaft",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Bauwirtschaft',
};

export default function Bauwirtschaft(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
