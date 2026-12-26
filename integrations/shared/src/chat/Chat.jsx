import { useEffect, useRef, useState } from 'react';
import Markdown from './Markdown.jsx';
import ResizeHandles from './ResizeHandles.jsx';
import { useChat } from '@ai-sdk/react';
import { attachPresence } from '@presence';
import { createConversation, conversationTrace } from '@agent';
import { intro, integration } from '@connection';

const icons = {
  chat: 'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4v-4a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2ZM7 9h10M7 13h6',
  close: 'M6 6l12 12M6 18 18 6',
  new: 'M5 12h14M12 5v14',
  send: 'M12 20V4m-7 7 7-7 7 7',
  stop: 'M6 6h12v12H6z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
};
export function Icon({ name }) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" aria-hidden="true"><path d={icons[name]} /></svg>;
}

function Action({ label, icon, ...props }) {
  return <button type="button" title={label} aria-label={label} {...props}><Icon name={icon} /></button>;
}

const toolNames = {
  python: 'Python', vacp_observe: 'Dashboard ansehen', vacp_state: 'Ansicht prüfen', vacp_capabilities: 'Diagramme erkunden',
  vacp_execute: 'Aktion ausführen', vacp_progress: 'Fortschritt',
};

function Message({ message }) {
  const assistant = message.role === 'assistant';
  const tools = message.parts.filter(p => p.type.startsWith('tool-'));
  const usage = message.metadata?.totalUsage;
  return <div className={assistant ? 'vc-answer' : 'vc-question'}>
    {tools.length > 0 && <details>
      <summary>{tools.length} {tools.length === 1 ? 'Schritt' : 'Schritte'}</summary>
      {tools.map(p => <details key={p.toolCallId}>
        <summary>{p.input?.narration || p.input?.message || toolNames[p.type.slice(5)]}</summary>
        {p.type === 'tool-python' ? <>
          <pre>{p.input?.code}</pre>
          <pre>{p.errorText ?? p.output}</pre>
        </> : <pre>{JSON.stringify({ input: p.input, output: p.output, error: p.errorText }, null, 2)}</pre>}
      </details>)}
    </details>}
    {message.parts.map((p, i) => p.type === 'text' && (
      assistant ? <Markdown key={i} text={p.text} /> : <p key={i}>{p.text}</p>
    ))}
    {usage?.totalTokens != null && <small>{usage.totalTokens.toLocaleString('de-DE')} Tokens</small>}
  </div>;
}

function Conversation({ connection, model, open, onBusy, page }) {
  const [chat] = useState(() => createConversation(connection.runtime, model));
  const [draft, setDraft] = useState('');
  const input = useRef(null);
  const history = useRef(null);
  const { messages, sendMessage, status, stop, error } = useChat({ chat });
  const busy = status === 'submitted' || status === 'streaming';
  useEffect(() => { onBusy(busy); }, [busy, onBusy]);
  useEffect(() => () => { void stop(); chat.dispose?.(); }, [stop, chat]);
  useEffect(() => { if (open) input.current.focus(); }, [open]);
  useEffect(() => {
    if (open) history.current.scrollTop = history.current.scrollHeight;
  }, [open, messages, error]);

  function submit(e) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    void sendMessage({ text: draft.trim() });
    setDraft('');
  }

  function download() {
    const trace = conversationTrace(page, model, messages, chat);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(trace, null, 2)], { type: 'application/json' }));
    a.download = integration + '-' + page.dashboard.slug + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const last = messages.at(-1);
  return <>
    <div className="vc-history" role="log" ref={history}>
      {!messages.length && <div className="vc-intro">
        <Icon name="chat" />
        <h3>Was möchten Sie wissen?</h3>
        <p>{intro}</p>
      </div>}
      {messages.map(m => <Message key={m.id} message={m} />)}
      {busy && <p className="vc-wait" role="status">Antwort wird erstellt …</p>}
      {error && <p role="alert">Anfrage fehlgeschlagen. {model.provider === 'ollama'
        ? 'Prüfen Sie, ob Ollama läuft und das Modell installiert ist.' : 'Prüfen Sie den Modellnamen und die Serverkonfiguration.'}</p>}
      {status === 'ready' && last?.role === 'assistant' && !last.parts.some(p => p.type === 'text' && p.text.trim()) &&
        <p role="status">Keine abschließende Antwort. Sie können nachfragen.</p>}
    </div>
    <form onSubmit={submit}>
      <textarea rows={2} ref={input} aria-label="Frage" placeholder="Ihre Frage …" value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
      {busy ? <Action icon="stop" label="Antwort stoppen" onClick={() => stop()} /> :
        <button aria-label="Frage senden" disabled={!draft.trim()}><Icon name="send" /></button>}
    </form>
    <footer><span>{model.provider === 'ollama' ? 'Lokal mit Ollama' : 'Daten werden an ' + model.provider + ' gesendet'}</span>
      <Action label="Chat und Schritte herunterladen" icon="download" disabled={!messages.length || busy} onClick={download} />
    </footer>
  </>;
}

export default function Chat({ connection, page, open, close }) {
  const panel = useRef(null);
  const [models, setModels] = useState(null);
  const [id, setId] = useState(null);
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // The overlay renders a separate React root synchronously.
    let detach;
    let active = true;
    queueMicrotask(() => { if (active) detach = attachPresence(connection); });
    return () => { active = false; queueMicrotask(() => detach?.()); };
  }, [connection]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/models', { signal: controller.signal }).then(r => r.json()).then(list => {
      const selected = list.find(m => m.available && m.model === sessionStorage.getItem(integration + '-model'))
        ?? list.find(m => m.available);
      setModels(list);
      setId(selected?.id);
    }).catch(() => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, []);
  const model = models?.find(m => m.id === id);
  return <section ref={panel} hidden={!open} className="vc-panel" aria-label="Dashboard-Chat"
    onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    <ResizeHandles panel={panel} />
    <header>
      <div><h2>Dashboard-Chat</h2><p>{page.dashboard.name}</p></div>
      <Action label="Neuer Chat" icon="new" disabled={busy} onClick={() => setTurn(n => n + 1)} />
      <Action label="Chat schließen" icon="close" onClick={close} />
    </header>
    {model ? <>
      <label className="vc-picker">Modell
        <select value={id} disabled={busy} onChange={e => {
          const next = Number(e.target.value);
          sessionStorage.setItem(integration + '-model', models[next].model);
          setId(next);
        }}>
          {models.map(m => <option key={m.id} value={m.id} disabled={!m.available}>
            {m.model} · {m.provider}{m.available ? '' : ' (Schlüssel fehlt)'}
          </option>)}
        </select>
      </label>
      <Conversation key={id + '-' + turn} {...{ connection, model, open, page }} onBusy={setBusy} />
    </> : <p className="vc-intro">{models ? 'Kein Modell verfügbar. Bitte prüfen Sie models.yaml.' : 'Modelle werden geladen …'}</p>}
  </section>;
}
