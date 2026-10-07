/**
 * Minimal Proxmox VE API client (https://pve.proxmox.com/pve-docs/api-viewer/).
 * Authenticates with an API token (Authorization: PVEAPIToken=user@realm!id=secret). The token never leaves the server.
 */
import https from 'node:https';
import fs from 'node:fs';

export class PveError extends Error {
  constructor(message: string, readonly status: number, readonly path: string, readonly kind: 'network' | 'auth' | 'permission' | 'not-found' | 'api' | 'timeout' | 'task') {
    super(message);
  }
}

export interface PveClientOptions {
  apiUrl: string;
  tokenId: string;
  tokenSecret: string;
  verifyTls: boolean;
  caFile?: string;
  timeoutMs?: number;
}

type Params = Record<string, string | number | boolean | string[] | undefined>;

export interface VmResource { vmid: number; name?: string; node: string; status: string; template?: number; tags?: string; maxmem?: number; pool?: string }
export interface TaskStatus { status: 'running' | 'stopped'; exitstatus?: string }

export interface AgentExecResult { exitcode: number; stdout: string; stderr: string; truncated: boolean }

function encode(params: Params): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const vals = Array.isArray(v) ? v : [typeof v === 'boolean' ? (v ? '1' : '0') : String(v)];
    for (const x of vals) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(x)}`);
  }
  return parts.join('&');
}

export class PveClient {
  private agent: https.Agent;
  private base: URL;
  constructor(private opts: PveClientOptions) {
    this.base = new URL(opts.apiUrl.replace(/\/+$/, '') + '/api2/json/');
    this.agent = new https.Agent({
      keepAlive: true,
      rejectUnauthorized: opts.verifyTls,
      ca: opts.caFile ? fs.readFileSync(opts.caFile) : undefined,
    });
  }

  get host() { return this.base.host; }

  request<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, params: Params = {}, extraHeaders: Record<string, string> = {}): Promise<T> {
    const url = new URL(path.replace(/^\//, ''), this.base);
    let body: string | undefined;
    if (method === 'GET' || method === 'DELETE') url.search = encode(params);
    else body = encode(params);
    return new Promise<T>((resolve, reject) => {
      const req = https.request(url, {
        method,
        agent: this.agent,
        timeout: this.opts.timeoutMs ?? 30000,
        headers: {
          Authorization: `PVEAPIToken=${this.opts.tokenId}=${this.opts.tokenSecret}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...extraHeaders,
        },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) {
            try { resolve((JSON.parse(text) as { data: T }).data); } catch { reject(new PveError(`Proxmox returned invalid JSON for ${path}`, status, path, 'api')); }
            return;
          }
          let detail = res.statusMessage ?? '';
          try {
            const j = JSON.parse(text) as { errors?: Record<string, string>; message?: string };
            if (j.errors) detail += ': ' + Object.entries(j.errors).map(([k, v]) => `${k}: ${v}`).join('; ');
            else if (j.message) detail += ': ' + j.message;
          } catch { /* not JSON */ }
          const kind = status === 401 ? 'auth' : status === 403 ? 'permission' : status === 404 ? 'not-found' : 'api';
          const hint = kind === 'auth' ? ' (check proxmox.token_id and PVE_TOKEN_SECRET)' : kind === 'permission' ? ' (the API token lacks a privilege; see docs/PROXMOX.md)' : '';
          reject(new PveError(`Proxmox ${method} ${path} failed with HTTP ${status} ${detail}${hint}`.trim(), status, path, kind));
        });
      });
      req.on('timeout', () => req.destroy(new PveError(`Proxmox did not answer ${method} ${path} in time`, 0, path, 'timeout')));
      req.on('error', (e) => reject(e instanceof PveError ? e : new PveError(`Cannot reach Proxmox at ${this.base.host}: ${(e as Error).message}`, 0, path, 'network')));
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  version() { return this.request<{ version: string; release: string }>('GET', '/version'); }
  nodeStatus(node: string) { return this.request<{ memory: { total: number; used: number; free: number; available?: number }; cpu: number }>('GET', `/nodes/${node}/status`); }
  vms() { return this.request<VmResource[]>('GET', '/cluster/resources', { type: 'vm' }); }
  vmConfig(node: string, vmid: number) { return this.request<Record<string, string | number>>('GET', `/nodes/${node}/qemu/${vmid}/config`); }
  vmStatus(node: string, vmid: number) { return this.request<{ status: string; qmpstatus?: string; agent?: number }>('GET', `/nodes/${node}/qemu/${vmid}/status/current`); }

  clone(node: string, templateVmid: number, p: { newid: number; name: string; full: boolean; pool?: string; storage?: string; description?: string }) {
    return this.request<string>('POST', `/nodes/${node}/qemu/${templateVmid}/clone`, {
      newid: p.newid, name: p.name, full: p.full, pool: p.pool, description: p.description,
      // A target storage is only valid for full clones; linked clones stay on the template's storage.
      storage: p.full ? p.storage : undefined,
    });
  }
  /** Asynchronous config update (returns a task UPID when Proxmox has to allocate storage, else null). */
  updateConfig(node: string, vmid: number, params: Params) { return this.request<string | null>('POST', `/nodes/${node}/qemu/${vmid}/config`, params); }
  start(node: string, vmid: number) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/status/start`); }
  /** Hard reset; Proxmox accepts no timeout here (unlike reboot and shutdown). */
  reset(node: string, vmid: number) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/status/reset`); }
  stop(node: string, vmid: number) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/status/stop`); }
  shutdown(node: string, vmid: number, timeout = 60) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/status/shutdown`, { timeout, forceStop: true }); }
  /** vmstate: include RAM, so a rollback resumes the running system instead of booting from disk. */
  snapshot(node: string, vmid: number, name: string, description = '', vmstate = false) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/snapshot`, { snapname: name, description, vmstate }); }
  rollback(node: string, vmid: number, name: string) { return this.request<string>('POST', `/nodes/${node}/qemu/${vmid}/snapshot/${encodeURIComponent(name)}/rollback`); }
  destroy(node: string, vmid: number) { return this.request<string>('DELETE', `/nodes/${node}/qemu/${vmid}`, { purge: true, 'destroy-unreferenced-disks': true }); }

  taskStatus(node: string, upid: string) { return this.request<TaskStatus>('GET', `/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`); }
  async taskLog(node: string, upid: string, limit = 20): Promise<string> {
    try {
      const lines = await this.request<{ n: number; t: string }[]>('GET', `/nodes/${node}/tasks/${encodeURIComponent(upid)}/log`, { limit: 500 });
      return lines.slice(-limit).map((l) => l.t).join('\n');
    } catch { return ''; }
  }

  /** Waits for a Proxmox task; throws with the task log tail if it fails. */
  async waitTask(node: string, upid: string | null, timeoutMs: number, what: string): Promise<void> {
    if (!upid) return;
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const s = await this.taskStatus(node, upid);
      if (s.status === 'stopped') {
        if (s.exitstatus === 'OK' || s.exitstatus?.startsWith('WARNINGS')) return;
        const log = await this.taskLog(node, upid);
        throw new PveError(`${what} a eșuat: ${s.exitstatus ?? 'eroare necunoscută'}${log ? `\n${log}` : ''}`, 0, upid, 'task');
      }
      if (Date.now() > deadline) throw new PveError(`${what} nu s-a terminat în ${Math.round(timeoutMs / 1000)} s`, 0, upid, 'timeout');
      await sleep(1500);
    }
  }

  agentPing(node: string, vmid: number) { return this.request<unknown>('POST', `/nodes/${node}/qemu/${vmid}/agent/ping`); }
  agentInterfaces(node: string, vmid: number) {
    return this.request<{ result: { name: string; 'hardware-address'?: string; 'ip-addresses'?: { 'ip-address': string; 'ip-address-type': string; prefix: number }[] }[] }>('GET', `/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces`);
  }

  /** Runs a command through the QEMU guest agent and waits for it to exit. */
  async agentExec(node: string, vmid: number, command: string[], input: string | undefined, timeoutMs: number): Promise<AgentExecResult> {
    const { pid } = await this.request<{ pid: number }>('POST', `/nodes/${node}/qemu/${vmid}/agent/exec`, { command, 'input-data': input });
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const s = await this.request<{ exited: number; exitcode?: number; 'out-data'?: string; 'err-data'?: string; 'out-truncated'?: number; 'err-truncated'?: number }>(
        'GET', `/nodes/${node}/qemu/${vmid}/agent/exec-status`, { pid });
      if (s.exited) return { exitcode: s.exitcode ?? -1, stdout: s['out-data'] ?? '', stderr: s['err-data'] ?? '', truncated: !!(s['out-truncated'] || s['err-truncated']) };
      if (Date.now() > deadline) throw new PveError(`guest agent command did not finish in ${Math.round(timeoutMs / 1000)} s`, 0, 'agent/exec', 'timeout');
      await sleep(400);
    }
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
