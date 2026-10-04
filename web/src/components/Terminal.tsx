/** Browser terminal: xterm.js ⇄ WebSocket ⇄ server ⇄ SSH (or Proxmox serial console). No credentials in the browser. */
import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

type Status = { kind: 'connecting' | 'connected' | 'closed'; text: string };

export function Terminal({ instanceId, node, mode, active, reconnectKey }: { instanceId: string; node: string; mode: 'ssh' | 'console'; active: boolean; reconnectKey: number }) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'connecting', text: 'Se conectează…' });
  const [nonce, setNonce] = useState(0);

  // One xterm per component instance.
  useEffect(() => {
    const t = new XTerm({
      cursorBlink: true, fontSize: 13.5, lineHeight: 1.15, scrollback: 5000, allowProposedApi: false,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', ui-monospace, Menlo, Consolas, monospace",
      theme: { background: '#0a0c0f', foreground: '#d7dde5', cursor: '#f08a24', cursorAccent: '#0a0c0f', selectionBackground: 'rgba(240,138,36,0.3)', black: '#1b1f25', red: '#ff5f56', green: '#3ccf7a', yellow: '#e3b341', blue: '#5aa9ff', magenta: '#b392f0', cyan: '#4fd1c5', white: '#d7dde5', brightBlack: '#5d6675', brightRed: '#ff7b72', brightGreen: '#56d364', brightYellow: '#f2cc60', brightBlue: '#79c0ff', brightMagenta: '#d2a8ff', brightCyan: '#76e4d8', brightWhite: '#ffffff' },
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current!);
    term.current = t; fit.current = f;
    const ro = new ResizeObserver(() => { try { f.fit(); } catch { /* hidden */ } });
    ro.observe(host.current!);
    t.onData((d) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ t: 'i', d })); });
    t.onResize(({ cols, rows }) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ t: 'r', c: cols, r: rows })); });
    return () => { ro.disconnect(); t.dispose(); term.current = null; };
  }, []);

  // (Re)connect.
  useEffect(() => {
    const t = term.current!;
    try { fit.current?.fit(); } catch { /* not visible yet */ }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws/terminal/${encodeURIComponent(instanceId)}/${encodeURIComponent(node)}?cols=${t.cols}&rows=${t.rows}${mode === 'console' ? '&mode=console' : ''}`;
    setStatus({ kind: 'connecting', text: 'Se conectează…' });
    const sock = new WebSocket(url);
    ws.current = sock;
    sock.onmessage = (ev) => {
      let m: { t: string; d: string };
      try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.t === 'o') t.write(m.d);
      else if (m.t === 's') { setStatus(m.d === 'connected' ? { kind: 'connected', text: mode === 'console' ? 'consolă serială' : 'ssh · root' } : { kind: 'connecting', text: m.d }); if (m.d === 'connected') t.focus(); }
      else if (m.t === 'x') setStatus({ kind: 'closed', text: m.d });
    };
    sock.onclose = () => setStatus((s) => (s.kind === 'closed' ? s : { kind: 'closed', text: 'Deconectat.' }));
    sock.onerror = () => setStatus({ kind: 'closed', text: 'Conexiunea terminalului a eșuat.' });
    return () => { sock.onclose = null; sock.close(); if (ws.current === sock) ws.current = null; };
  }, [instanceId, node, mode, nonce, reconnectKey]);

  useEffect(() => { if (active) { setTimeout(() => { try { fit.current?.fit(); } catch { /* */ } term.current?.focus(); }, 30); } }, [active]);

  return (
    <div className="term-wrap" style={{ position: 'relative', height: '100%' }}>
      <div ref={host} style={{ height: '100%' }} />
      {status.kind !== 'closed' && <div className="term-status">{status.kind === 'connecting' ? '● ' : '● '}{status.text}</div>}
      {status.kind === 'closed' && (
        <div className="term-overlay">
          <div className="box">
            <div style={{ marginBottom: 12 }}>{status.text}</div>
            <button className="btn primary" onClick={() => { term.current?.reset(); setNonce((n) => n + 1); }}>Reconectează</button>
          </div>
        </div>
      )}
    </div>
  );
}
