import { createHash } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('./node_modules/pyodide/', import.meta.url);
const { packages } = JSON.parse(readFileSync(new URL('pyodide-lock.json', root)));
const { version } = JSON.parse(readFileSync(new URL('package.json', root)));
const required = new Set(['pandas']);
for (const name of required) for (const dep of packages[name].depends) required.add(dep);
const wheels = [...required].map(name => packages[name]);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const { file_name, sha256 } of wheels) {
    const target = new URL(file_name, root);
    if (existsSync(target)) continue;
    const response = await fetch('https://cdn.jsdelivr.net/pyodide/v' + version + '/full/' + file_name);
    if (!response.ok) throw Error(file_name + ': ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Invalid wheel: ' + file_name);
    writeFileSync(target, bytes);
  }
}

// Serve only pinned runtime assets, in both dev and preview. No CDN at runtime.
export function servePython(server) {
  const files = ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip',
    'pyodide-lock.json', ...wheels.map(w => w.file_name)];
  server.middlewares.use('/api/python', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    if (req.url === '/') return res.end(JSON.stringify(files));
    const name = req.url.slice(1);
    if (!files.includes(name)) return res.writeHead(404).end();
    res.end(readFileSync(new URL(name, root)));
  });
}
