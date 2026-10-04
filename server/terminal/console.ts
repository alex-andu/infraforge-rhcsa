/**
 * Proxmox serial console (termproxy + vncwebsocket, the protocol of Proxmox's own xterm.js console).
 * Proxmox does not accept API tokens on the console websocket, so this uses a ticket for a separate,
 * console-only Proxmox user (privilege VM.Console on the lab pool). Credentials never reach the browser.
 *
 * Protocol after the websocket opens: send "<user>:<ticket>\n", wait for "OK", then
 *   data   "0:<byte length>:<data>"   resize "1:<cols>:<rows>:"   keepalive "2"
 */
import https from 'node:https';
import fs from 'node:fs';
import WebSocket from 'ws';

export interface ConsoleConfig { apiUrl: string; user: string; password: string; verifyTls: boolean; caFile?: string }

function post<T>(cfg: ConsoleConfig, path: string, params: Record<string, string>, headers: Record<string, string> = {}): Promise<T> {
  const url = new URL(cfg.apiUrl.replace(/\/+$/, '') + '/api2/json' + path);
  const body = new URLSearchParams(params).toString();
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST', timeout: 20000, rejectUnauthorized: cfg.verifyTls, ca: cfg.caFile ? fs.readFileSync(cfg.caFile) : undefined,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), ...headers },
    }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        if ((res.statusCode ?? 0) >= 300) return reject(new Error(`Proxmox ${path}: HTTP ${res.statusCode} ${res.statusMessage ?? ''}`));
        try { resolve((JSON.parse(text) as { data: T }).data); } catch { reject(new Error(`Proxmox ${path}: invalid response`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

export class ConsoleSession {
  private ws: WebSocket | null = null;
  private ping: NodeJS.Timeout | null = null;
  constructor(private cfg: ConsoleConfig, private node: string, private vmid: number) {}

  async open(onData: (d: string) => void, onClose: (reason: string) => void) {
    const auth = await post<{ ticket: string; CSRFPreventionToken: string; username: string }>(this.cfg, '/access/ticket', { username: this.cfg.user, password: this.cfg.password });
    const cookie = `PVEAuthCookie=${encodeURIComponent(auth.ticket)}`;
    const term = await post<{ port: number | string; ticket: string; user: string }>(this.cfg, `/nodes/${this.node}/qemu/${this.vmid}/termproxy`, { serial: 'serial0' },
      { Cookie: cookie, CSRFPreventionToken: auth.CSRFPreventionToken });
    const base = new URL(this.cfg.apiUrl.replace(/\/+$/, ''));
    const wsUrl = `wss://${base.host}/api2/json/nodes/${this.node}/qemu/${this.vmid}/vncwebsocket?port=${term.port}&vncticket=${encodeURIComponent(term.ticket)}`;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, 'binary', { headers: { Cookie: cookie }, rejectUnauthorized: this.cfg.verifyTls, ca: this.cfg.caFile ? fs.readFileSync(this.cfg.caFile) : undefined });
      this.ws = ws;
      let authed = false;
      ws.on('open', () => ws.send(`${term.user}:${term.ticket}\n`));
      ws.on('message', (data: Buffer) => {
        const s = data.toString('utf8');
        if (!authed) {
          if (s.startsWith('OK')) {
            authed = true;
            this.ping = setInterval(() => this.ws?.send('2'), 30000);
            resolve();
            if (s.length > 2) onData(s.slice(2));
          } else reject(new Error(`console authentication refused: ${s.slice(0, 80)}`));
          return;
        }
        onData(s);
      });
      ws.on('error', (e) => (authed ? onClose(`Eroare de conexiune la consolă: ${e.message}`) : reject(e)));
      ws.on('close', () => { if (this.ping) clearInterval(this.ping); if (authed) onClose('Consola serială s-a închis.'); });
    });
  }

  write(d: string) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(`0:${Buffer.byteLength(d, 'utf8')}:${d}`); }
  resize(cols: number, rows: number) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(`1:${cols}:${rows}:`); }
  close() { if (this.ping) clearInterval(this.ping); this.ws?.close(); }
}
