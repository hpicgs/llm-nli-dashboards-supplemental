import {
  createDuckDbDataSchemaHandler, createDuckDbDataSqlHandler,
  registerVacpDataSchemaAction, registerVacpDataSqlAction,
} from '@ethivia/vacp-sdk/data';

export function visibleColumns(card) {
  const { visibility } = card.read();
  const indices = new Set([0]);
  card.indicator.chart.series.forEach((s, i) => {
    if (visibility[i]) indices.add(s.csvColumnIndex);
  });
  return card.table.header.filter((_, i) => indices.has(i));
}

const quote = name => '"' + name.replaceAll('"', '""') + '"';

export function registerData(actions, charts) {
  const handles = new Map(charts.map(c => [c.handle, c]));
  const inputRefs = [...handles.keys()];
  const tables = new Map();
  let database;
  let disposed = false;

  async function resolve(ref) {
    const chart = handles.get(ref);
    if (!chart || disposed) throw Error('Unbekannter Datensatz');
    database ??= import('./duckdb.js').then(m => m.openDatabase());
    const db = await database;
    if (!tables.has(ref)) {
      if (disposed) throw Error('Dashboard geschlossen');
      const load = db.load(chart.table, chart.card.table, chart.card.data.isCategory);
      tables.set(ref, load);
      load.catch(() => tables.delete(ref));
    }
    await tables.get(ref);
    if (disposed) throw Error('Dashboard geschlossen');
    const allSql = 'SELECT * FROM ' + chart.table;
    const selectedSql = 'SELECT ' + visibleColumns(chart.card).map(quote).join(', ') + ' FROM ' + chart.table;
    return { db: db.client, chart, allSql, selectedSql };
  }

  registerVacpDataSqlAction(actions, async params => {
    const { db, allSql, selectedSql } = await resolve(params.handleRef);
    return createDuckDbDataSqlHandler({
      duckdb: db, resolveHandle: () => ({ allSql, selectedSql }),
    })(params);
  }, { inputRefs });

  registerVacpDataSchemaAction(actions, async params => {
    const { db, chart, selectedSql } = await resolve(params.handleRef);
    // Each visibility pattern has its own view so simultaneous schema calls
    // can't change the columns being described by an earlier call.
    const table = chart.table + '_visible_' + chart.card.read().visibility.map(Number).join('');
    await db.exec('CREATE VIEW IF NOT EXISTS ' + table + ' AS ' + selectedSql);
    return createDuckDbDataSchemaHandler({
      duckdb: db, resolveHandle: () => ({ table, allTable: chart.table }),
    })(params);
  }, { inputRefs });

  return () => {
    disposed = true;
    database?.then(db => db.dispose()).catch(console.error);
  };
}
