/**
 * Browser terminal gateway: WebSocket (browser) ⇄ SSH (lab VM). The browser never sees credentials: the server
 * authenticates to the VM with the platform key and opens `sudo -i` in a PTY so the learner works as root,
 * as in the exam. Serial console sessions (for emergency mode and boot labs) go through Proxmox termproxy.
 *
 * Wire protocol (JSON text frames):
 *   browser → server  {t:'i', d:string}   keyboard input
 *                     {t:'r', c:number, r:number}  resize
 *   server → browser  {t:'o', d:string}   terminal output
 *                     {t:'s', d:string}   status line (connecting, connected)
 *                     {t:'x', d:string}   session ended (reason)
 */
import type { WebSocket } from 'ws';
import type { ClientChannel } from 'ssh2';
import type { LabEngine, NodeRow } from '../lab/engine.ts';
import { ConsoleSession } from './console.ts';

const send = (ws: WebSocket, msg: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };

export async function attachSshTerminal(ws: WebSocket, engine: LabEngine, instanceId: string, node: NodeRow, cols: number, rows: number) {
  send(ws, { t: 's', d: `Conectare la ${node.name} (${node.ip})…` });
  let conn;
  try {
    conn = await engine.terminalConnection(node);
  } catch (e) {
    send(ws, { t: 'x', d: `Nu se poate deschide SSH către ${node.name}: ${(e as Error).message}. Dacă ai modificat rețeaua de management sau ai oprit sshd, folosește butonul Resetează${engine.consoleConfig() ? ' sau consola serială' : ''}.` });
    ws.close();
    return;
  }
  conn.exec('sudo -i', { pty: { term: 'xterm-256color', cols, rows } }, (err, stream: ClientChannel) => {
    if (err) { send(ws, { t: 'x', d: `Shell-ul nu poate fi pornit: ${err.message}` }); ws.close(); conn.end(); return; }
    engine.markRunning(instanceId);
    engine.event(instanceId, 'info', `terminal opened on ${node.name}`);
    send(ws, { t: 's', d: 'connected' });
    stream.on('data', (d: Buffer) => send(ws, { t: 'o', d: d.toString('utf8') }));
    stream.stderr.on('data', (d: Buffer) => send(ws, { t: 'o', d: d.toString('utf8') }));
    stream.on('close', () => { send(ws, { t: 'x', d: 'Shell-ul s-a închis.' }); ws.close(); conn.end(); });
    ws.on('message', (raw) => {
      let m: { t: string; d?: string; c?: number; r?: number };
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.t === 'i' && typeof m.d === 'string') stream.write(m.d);
      else if (m.t === 'r' && m.c && m.r) stream.setWindow(Math.min(500, m.r), Math.min(1000, m.c), 0, 0);
    });
    ws.on('close', () => { stream.close(); conn.end(); });
  });
  conn.on('error', (e) => { send(ws, { t: 'x', d: `SSH connection lost: ${e.message}` }); ws.close(); });
  conn.on('close', () => { if (ws.readyState === ws.OPEN) { send(ws, { t: 'x', d: 'Conexiunea la VM s-a închis (a repornit?). Reconectează-te când revine.' }); ws.close(); } });
}

export async function attachConsole(ws: WebSocket, engine: LabEngine, instanceId: string, node: NodeRow, cols: number, rows: number) {
  const cfg = engine.consoleConfig();
  if (!cfg) { send(ws, { t: 'x', d: 'Consola serială nu este configurată pe acest server (proxmox.console).' }); ws.close(); return; }
  send(ws, { t: 's', d: `Se deschide consola serială pentru ${node.name} (VM ${node.vmid})…` });
  const session = new ConsoleSession(cfg, node.pve_node!, node.vmid!);
  try {
    await session.open(
      (d) => send(ws, { t: 'o', d }),
      (reason) => { send(ws, { t: 'x', d: reason }); ws.close(); },
    );
  } catch (e) {
    send(ws, { t: 'x', d: `Consola serială nu poate fi deschisă: ${(e as Error).message}` });
    ws.close();
    return;
  }
  engine.event(instanceId, 'info', `serial console opened on ${node.name}`);
  send(ws, { t: 's', d: 'connected' });
  session.resize(cols, rows);
  session.write('\r');
  ws.on('message', (raw) => {
    let m: { t: string; d?: string; c?: number; r?: number };
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.t === 'i' && typeof m.d === 'string') session.write(m.d);
    else if (m.t === 'r' && m.c && m.r) session.resize(m.c, m.r);
  });
  ws.on('close', () => session.close());
}
