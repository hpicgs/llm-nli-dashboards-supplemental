import { Float64, Table, Utf8, vectorFromArray } from 'apache-arrow';
import { createDuckDbWasmClient, instantiateDuckDbWasm } from '@ethivia/vacp-duckdb';
import mvpModule from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import mvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import ehModule from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import ehWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';

export async function openDatabase() {
  const duckdb = await instantiateDuckDbWasm({ bundles: {
    mvp: { mainModule: mvpModule, mainWorker: mvpWorker },
    eh: { mainModule: ehModule, mainWorker: ehWorker },
  } });
  try {
    const connection = await duckdb.connect();
    const client = await createDuckDbWasmClient({ duckdb, connection });
    return {
      client,
      async load(table, { header, rows }, isCategory) {
        // Preserve the source layout. Never derive SQL fields from rendered points.
        const columns = header.map((name, i) => {
          const category = i === 0 && isCategory;
          const values = rows.map(row => !category && row[i] === '' ? null : row[i]);
          const numeric = !category &&
            values.every(v => v === null || (v.trim() && Number.isFinite(Number(v))));
          const vector = numeric
            ? vectorFromArray(values.map(v => v === null ? null : Number(v)), new Float64())
            : vectorFromArray(values, new Utf8());
          return [name, vector];
        });
        const data = new Table(Object.fromEntries(columns));
        await connection.insertArrowTable(data, { name: table, create: true });
      },
      async dispose() {
        try {
          await client.dispose();
          await connection.close();
        } finally {
          await duckdb.terminate();
        }
      },
    };
  } catch (error) {
    await duckdb.terminate();
    throw error;
  }
}
