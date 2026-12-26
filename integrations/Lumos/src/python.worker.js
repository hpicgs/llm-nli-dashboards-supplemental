// Classic worker. The pinned Pyodide and Emscripten scripts precede this file.
let python;
let output;
function write(line) {
  if (output.length < 16000) output += line + '\n';
}

async function start({ assets, csv }) {
  // Pyodide loads exclusively from buffers delivered by the parent.
  self.fetch = async url => {
    const name = new URL(url).pathname.split('/').pop();
    if (!Object.hasOwn(assets, name)) throw Error('Unavailable resource');
    const type = name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    return new Response(assets[name], { headers: { 'Content-Type': type } });
  };
  python = await loadPyodide({ indexURL: 'https://runtime.invalid/', stdout: write, stderr: write });
  await python.loadPackage('pandas');
  for (const [path, text] of Object.entries(csv)) {
    python.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    python.FS.writeFile(path, text);
  }
  self.fetch = undefined;
}

self.onmessage = async ({ data }) => {
  output = '';
  try {
    if (!python) {
      await start(data);
      return self.postMessage({ ready: true });
    }
    const value = await python.runPythonAsync(data.code);
    if (value !== undefined) write(String(value));
    value?.destroy?.();
  } catch (error) {
    if (!data.code) return self.postMessage({ error: String(error) });
    write(String(error));
  }
  self.postMessage({ output: output.length > 16000 ? output.slice(0, 16000) + '\n[truncated]' : output });
};
