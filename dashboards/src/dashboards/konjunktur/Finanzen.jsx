// Dashboard Konjunktur – Finanzen
// Original: https://www.dashboard-konjunktur.de/konjunktur/Finanzen
// Data: data/snapshot/konjunktur/dashboards/Finanzen.json (snapshot 2026-10-13)
// 10 indicator cards, in display order:
//    1. Kassenmäßige Steuereinnahmen aus Gemeinschaft-, Bundes- und Landessteuern  [line, csv/70e2c98a-b961-4383-aff6-aba1c657d8b3.csv]
//    2. Bereinigte kassenmäßige Steuereinnahmen aus Gemeinschaft-, Bundes- und Landessteuern  [line, csv/7902a06e-a34e-405c-9bd3-7f6a0006fa2c.csv]
//    3. Kassenmäßige Steuereinnahmen von Bund und Ländern  [line, csv/64646458-be1d-4e84-af1c-0df2f8e0e9ec.csv]
//    4. Kassenmäßige Steuereinnahmen insgesamt und der Gemeinden/Gemeindeverbände  [line, csv/deca5865-a5b1-4124-903a-cbaf1e8b8c7d.csv]
//    5. Kassenmäßige Steuereinnahmen aus Gemeindesteuern  [line, csv/ddcad4ab-8cff-4303-b5f2-708eac832c03.csv]
//    6. Verschuldung des Bundeshaushalts und seiner Sondervermögen  [line, csv/f069e30d-9277-4880-ab50-c541e4aa0423.csv]
//    7. Verschuldung des Bundes inklusive Darlehensfinanzierung nach Restlaufzeiten  [line, csv/26f2b983-7aca-4952-af85-2b24986c609b.csv]
//    8. Verschuldung der bedeutendsten Sondervermögen des Bundes  [line, csv/8a47a6ab-1693-4607-8a92-1be83f13f32f.csv]
//    9. Renditen Bundeswertpapiere  [line, csv/e770022f-deb5-46d2-a10e-ed761d068533.csv]
//   10. Kreditvergaben  [line, csv/0c33c020-4664-4fdf-aa1a-b9f1c242028b.csv]
import DashboardPage from '../../components/DashboardPage.jsx';

export const meta = {
  site: 'konjunktur',
  slug: 'Finanzen',
  name: "Finanzen",
  original: 'https://www.dashboard-konjunktur.de/konjunktur/Finanzen',
};

export default function Finanzen(props) {
  return <DashboardPage site={meta.site} slug={meta.slug} {...props} />;
}
