import sandbox from './sandbox.html?raw';
import worker from './python.worker.js?raw';

let assets;
async function loadAssets() {
  const root = '/api/python/';
  const files = await (await fetch(root)).json();
  const entries = await Promise.all(files.map(async name => {
    const response = await fetch(root + name);
    if (!response.ok) throw Error('Python runtime unavailable: ' + name);
    return [name, await response.arrayBuffer()];
  }));
  const { 'pyodide.js': loader, 'pyodide.asm.js': wasm, ...buffers } = Object.fromEntries(entries);
  return { source: [loader, '\n;', wasm, '\n;', worker], buffers };
}

// One isolated interpreter per conversation. Calls share variables and run in order.
export function interpreter(csv) {
  let frame, port, queue = Promise.resolve();
  function dispose() {
    port?.close();
    frame?.remove();
    frame = port = undefined;
  }
  async function execute(code, signal) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(60000);
    const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      const starting = !frame;
      if (starting) {
        assets ??= loadAssets().catch(error => { assets = undefined; throw error; });
        const { source, buffers } = await assets;
        stop.throwIfAborted();
        frame = document.createElement('iframe');
        frame.hidden = true;
        frame.sandbox = 'allow-scripts';
        frame.srcdoc = sandbox;
        const { port1, port2 } = new MessageChannel();
        port = port1;
        frame.onload = () => frame?.contentWindow.postMessage({ source, init: { assets: buffers, csv } }, '*', [port2]);
        document.body.append(frame);
      }
      return await new Promise((resolve, reject) => {
        const abort = () => reject(stop.reason);
        stop.addEventListener('abort', abort, { once: true });
        port.onmessage = ({ data }) => {
          if (data.ready) {
            port.postMessage({ code });
            return;
          }
          stop.removeEventListener('abort', abort);
          if (typeof data.output === 'string') resolve(data.output);
          else reject(Error(data.error || 'Invalid Python response'));
        };
        if (!starting) port.postMessage({ code });
      });
    } catch (error) {
      dispose();
      throw error;
    }
  }
  return {
    run(code, signal) {
      const result = queue.then(() => execute(code, signal));
      queue = result.catch(() => {});
      return result;
    },
    dispose,
  };
}
